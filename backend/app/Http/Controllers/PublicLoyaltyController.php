<?php
namespace App\Http\Controllers;

use App\Services\Monetization\LoyaltyService;
use App\Services\Monetization\VisibilityService;
use App\Support\Monarch;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PublicLoyaltyController extends Controller
{
    private function cust(Request $r) { $u = $r->attributes->get('user'); return ($u && $u->role === 'customer') ? $u : null; }
    private function unauth() { return response()->json(['error' => 'unauthorized'], 401); }
    private function merchant(string $slug): ?object { return DB::selectOne('SELECT * FROM merchants WHERE slug=?', [$slug]); }

    public function merchants(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $rows = DB::select("SELECT p.*, m.slug, m.name_ar, m.name_en, m.logo_color, b.available_points, b.pending_points
            FROM loyalty_programs p JOIN merchants m ON m.id=p.merchant_id
            LEFT JOIN loyalty_balances b ON b.merchant_id=p.merchant_id AND b.user_id=?
            WHERE p.status IN ('active','paused') ORDER BY p.id", [$u->id]);
        $out = [];
        foreach ($rows as $row) {
            $hasBalance = ((int) ($row->available_points ?? 0) + (int) ($row->pending_points ?? 0)) > 0;
            if (!$hasBalance && !VisibilityService::isPublic((int) $row->merchant_id)) continue;
            $paused = LoyaltyService::paused((int) $row->merchant_id);
            $out[] = [
                'merchant' => $row->slug, 'name' => ['ar' => $row->name_ar, 'en' => $row->name_en],
                'available' => (int) ($row->available_points ?? 0), 'pending' => (int) ($row->pending_points ?? 0),
                'status' => $paused ? 'paused' : 'active', 'loyalty_rate' => $row->loyalty_rate,
                'currency_per_point' => $row->currency_per_point,
            ];
        }
        return response()->json($out);
    }

    public function balance(Request $r, string $merchant)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $m = $this->merchant($merchant);
        if (!$m) return response()->json(['error' => 'not_found'], 404);
        $p = DB::selectOne('SELECT * FROM loyalty_programs WHERE merchant_id=?', [$m->id]);
        $b = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=?', [$m->id, $u->id]);
        $failed = (int) (DB::selectOne("SELECT COUNT(*) n FROM system_outbox WHERE event_type='loyalty.earn' AND status IN ('failed','processing') AND JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.user_id'))=?", [(string) $u->id])->n ?? 0);
        return response()->json([
            'merchant' => $m->slug, 'available' => (int) ($b->available_points ?? 0),
            'pending' => (int) ($b->pending_points ?? 0), 'paused' => LoyaltyService::paused((int) $m->id),
            'failed_review' => $failed > 0, 'program' => $p ? ['rate' => $p->loyalty_rate, 'currency_per_point' => $p->currency_per_point, 'status' => $p->status] : null,
        ]);
    }

    public function rewards(Request $r, string $merchant)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $m = $this->merchant($merchant);
        if (!$m) return response()->json(['error' => 'not_found'], 404);
        $b = DB::selectOne('SELECT available_points FROM loyalty_balances WHERE merchant_id=? AND user_id=?', [$m->id, $u->id]);
        $avail = (int) ($b->available_points ?? 0);
        $rows = DB::select("SELECT id, name_ar, name_en, description_ar, points_required, status FROM loyalty_rewards WHERE merchant_id=? AND status='active' ORDER BY points_required", [$m->id]);
        return response()->json(array_map(fn ($x) => (array) $x + ['reachable' => $avail >= (int) $x->points_required], $rows));
    }

    public function transactions(Request $r, string $merchant)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $m = $this->merchant($merchant);
        if (!$m) return response()->json(['error' => 'not_found'], 404);
        return response()->json(DB::select('SELECT type, points, description, created_at, expires_at FROM loyalty_transactions WHERE merchant_id=? AND user_id=? ORDER BY id DESC LIMIT 100', [$m->id, $u->id]));
    }

    public function redeem(Request $r, string $merchant)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $m = $this->merchant($merchant);
        if (!$m) return response()->json(['error' => 'not_found'], 404);
        if (LoyaltyService::paused((int) $m->id)) return response()->json(['error' => 'loyalty_inactive'], 409);
        $idem = (string) ($r->input('idempotency_key') ?: ('c' . $u->id . '-r' . $r->input('reward_id') . '-' . (int) floor(Monarch::now() / 1000)));
        try {
            return response()->json(LoyaltyService::redeemReward((int) $m->id, (int) $u->id, (int) $r->input('reward_id'), $idem));
        } catch (\RuntimeException $e) {
            $code = $e->getMessage();
            $st = in_array($code, ['not_found'], true) ? 404 : 409;
            return response()->json(['error' => $code], $st);
        }
    }
}
