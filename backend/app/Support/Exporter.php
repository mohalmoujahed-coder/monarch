<?php
namespace App\Support;

/**
 * Report exports: real .xlsx workbooks (Office Open XML written directly with ZipArchive — RTL sheet for Arabic,
 * frozen header, number/date formats and SUM totals) and print-ready HTML (browser "Save as PDF" keeps full Arabic shaping).
 * Columns: [['key'=>..,'ar'=>..,'en'=>..,'type'=>'money'|'date'|'int'|'pct','w'=>width,'total'=>false]]
 */
final class Exporter
{
    private static function x($s): string { return htmlspecialchars((string) $s, ENT_XML1 | ENT_QUOTES, 'UTF-8'); }
    private static function col(int $n): string { $s = ''; while ($n > 0) { $m = ($n - 1) % 26; $s = chr(65 + $m) . $s; $n = intdiv($n - 1, 26); } return $s; }
    private static function val(array $c, $row) { $row = (array) $row; return $row[$c['key']] ?? null; }

    public static function xlsx(string $title, array $cols, array $rows, string $lang, string $filename)
    {
        $tz = new \DateTimeZone('Asia/Damascus');
        $n = count($cols); $last = self::col($n);
        $style = ['money' => 2, 'date' => 3, 'pct' => 4, 'int' => 5];
        $sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
        $sheet .= '<sheetViews><sheetView workbookViewId="0"' . ($lang === 'ar' ? ' rightToLeft="1"' : '') . '><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>';
        foreach ($cols as $i => $c) $sheet .= '<col min="' . ($i + 1) . '" max="' . ($i + 1) . '" width="' . max(12, min(40, $c['w'] ?? 16)) . '" customWidth="1"/>';
        $sheet .= '</cols><sheetData>';
        $str = fn ($ref, $v, $s = 0) => '<c r="' . $ref . '" t="inlineStr"' . ($s ? ' s="' . $s . '"' : '') . '><is><t xml:space="preserve">' . self::x($v) . '</t></is></c>';
        $sheet .= '<row r="1">' . $str('A1', 'MONARCH — ' . $title, 6) . '</row>';
        $sheet .= '<row r="2">' . $str('A2', ($lang === 'ar' ? 'تاريخ التصدير: ' : 'Exported: ') . (new \DateTime('now', $tz))->format('d/m/Y, H:i:s'), 7) . '</row>';
        $sheet .= '<row r="3" ht="22" customHeight="1">';
        foreach ($cols as $i => $c) $sheet .= $str(self::col($i + 1) . '3', $lang === 'ar' ? $c['ar'] : $c['en'], 1);
        $sheet .= '</row>';
        $ri = 3;
        foreach ($rows as $row) {
            $ri++; $sheet .= '<row r="' . $ri . '">';
            foreach ($cols as $i => $c) {
                $ref = self::col($i + 1) . $ri; $v = self::val($c, $row); $t = $c['type'] ?? null;
                if ($v === null || $v === '') { $sheet .= '<c r="' . $ref . '"/>'; continue; }
                if ($t === 'date') { $d = (new \DateTime('@' . intdiv((int) $v, 1000)))->setTimezone($tz); $serial = 25569 + ($d->getTimestamp() + $d->getOffset()) / 86400; $sheet .= '<c r="' . $ref . '" s="3"><v>' . $serial . '</v></c>'; continue; }
                if (is_numeric($v) && $t) { $sheet .= '<c r="' . $ref . '" s="' . $style[$t] . '"><v>' . ($v + 0) . '</v></c>'; continue; }
                $sheet .= is_int($v) || is_float($v) ? '<c r="' . $ref . '"><v>' . $v . '</v></c>' : $str($ref, $v);
            }
            $sheet .= '</row>';
        }
        $hasTotals = $rows && array_filter($cols, fn ($c) => ($c['type'] ?? null) === 'money' && ($c['total'] ?? true) !== false);
        if ($hasTotals) {
            $ri++; $sheet .= '<row r="' . $ri . '">';
            foreach ($cols as $i => $c) {
                $L = self::col($i + 1);
                if ($i === 0) $sheet .= $str($L . $ri, $lang === 'ar' ? 'الإجمالي' : 'Total', 8);
                elseif (($c['type'] ?? null) === 'money' && ($c['total'] ?? true) !== false) $sheet .= '<c r="' . $L . $ri . '" s="9"><f>SUM(' . $L . '4:' . $L . ($ri - 1) . ')</f></c>';
                else $sheet .= '<c r="' . $L . $ri . '" s="8"/>';
            }
            $sheet .= '</row>';
        }
        $sheet .= '</sheetData><mergeCells count="2"><mergeCell ref="A1:' . $last . '1"/><mergeCell ref="A2:' . $last . '2"/></mergeCells></worksheet>';
        $styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            . '<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/><numFmt numFmtId="166" formatCode="0.0&quot;%&quot;"/></numFmts>'
            . '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="15"/><color rgb="FF6C2BD9"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF777777"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            . '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0D0D1A"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF5F4F8"/></patternFill></fill></fills>'
            . '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="10">'
            . '<xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
            . '<xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="166" applyNumberFormat="1"/><xf numFmtId="1" applyNumberFormat="1"/>'
            . '<xf fontId="2" applyFont="1"/><xf fontId="3" applyFont="1"/><xf fontId="4" fillId="3" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="4" fillId="3" applyNumberFormat="1" applyFont="1" applyFill="1"/>'
            . '</cellXfs></styleSheet>';
        $sheetName = self::x(mb_substr(preg_replace('#[\\\\/?*\[\]:]#u', ' ', $title), 0, 30));
        $tmp = tempnam(storage_path('app'), 'xlsx');
        $z = new \ZipArchive(); $z->open($tmp, \ZipArchive::OVERWRITE);
        $z->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
        $z->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
        $z->addFromString('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>MONARCH</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' . gmdate('Y-m-d\TH:i:s\Z') . '</dcterms:created></cp:coreProperties>');
        $z->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' . $sheetName . '" sheetId="1" r:id="rId1"/></sheets></workbook>');
        $z->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
        $z->addFromString('xl/worksheets/sheet1.xml', $sheet);
        $z->addFromString('xl/styles.xml', $styles);
        $z->close();
        return response()->download($tmp, $filename . '.xlsx', ['Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])->deleteFileAfterSend(true);
    }

    public static function printable(string $title, string $subtitle, array $cols, array $rows, array $kpis, string $lang)
    {
        $e = fn ($s) => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
        $tz = new \DateTimeZone('Asia/Damascus');
        $fmt = function ($c, $v) use ($e, $tz) {
            if ($v === null || $v === '') return '—';
            return match ($c['type'] ?? null) {
                'money' => number_format((float) $v), 'pct' => number_format((float) $v, 1) . '%',
                'date' => (new \DateTime('@' . intdiv((int) $v, 1000)))->setTimezone($tz)->format('d/m/Y, H:i'), default => $e($v),
            };
        };
        $dir = $lang === 'ar' ? 'rtl' : 'ltr';
        $totals = array_map(fn ($c) => (($c['type'] ?? null) === 'money' && ($c['total'] ?? true) !== false) ? array_sum(array_map(fn ($r) => (float) (self::val($c, $r) ?? 0), $rows)) : null, $cols);
        $h = '<!doctype html><html lang="' . $lang . '" dir="' . $dir . '"><head><meta charset="utf-8"><title>MONARCH — ' . $e($title) . '</title><style>'
            . '@page{size:A4;margin:14mm}body{font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif;color:#0D0D1A;margin:0;padding:24px;background:#fff}'
            . 'header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0D0D1A;padding-bottom:12px;margin-bottom:18px}.brand{font:700 22px/1 Georgia,serif;letter-spacing:.18em}.brand i{color:#D6B46A;font-style:normal}'
            . 'h1{font-size:18px;margin:6px 0 2px}small{color:#777}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:0 0 18px}.kpi{border:1px solid #e6e3ee;border-radius:10px;padding:10px 12px}.kpi b{display:block;font-size:17px;color:#6C2BD9}.kpi span{font-size:11px;color:#666}'
            . 'table{width:100%;border-collapse:collapse;font-size:11px}th{background:#0D0D1A;color:#fff;font-weight:600;padding:7px 6px;text-align:start}td{padding:6px;border-bottom:1px solid #eee}tr:nth-child(even) td{background:#F5F4F8}tfoot td{font-weight:700;background:#f1ecfb!important;border-top:2px solid #6C2BD9}'
            . '.num{font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}.bar{position:fixed;inset-inline-end:16px;top:16px}.bar button{background:#6C2BD9;color:#fff;border:0;border-radius:10px;padding:10px 16px;font:600 13px inherit;cursor:pointer}@media print{.bar{display:none}body{padding:0}}'
            . '</style></head><body><div class="bar"><button id="p">' . ($lang === 'ar' ? 'حفظ PDF / طباعة' : 'Save PDF / Print') . '</button></div>'
            . '<header><div><div class="brand">MON<i>A</i>RCH</div><h1>' . $e($title) . '</h1><small>' . $e($subtitle) . '</small></div><small>' . ($lang === 'ar' ? 'تاريخ الإصدار' : 'Issued') . ': ' . (new \DateTime('now', $tz))->format('d/m/Y, H:i:s') . '</small></header>';
        if ($kpis) { $h .= '<div class="kpis">'; foreach ($kpis as $k) $h .= '<div class="kpi"><b class="num">' . $e($k['value']) . '</b><span>' . $e($k['label']) . '</span></div>'; $h .= '</div>'; }
        $h .= '<table><thead><tr>'; foreach ($cols as $c) $h .= '<th>' . $e($lang === 'ar' ? $c['ar'] : $c['en']) . '</th>'; $h .= '</tr></thead><tbody>';
        foreach ($rows as $r) { $h .= '<tr>'; foreach ($cols as $c) $h .= '<td class="' . (in_array($c['type'] ?? '', ['money', 'int', 'pct'], true) ? 'num' : '') . '">' . $fmt($c, self::val($c, $r)) . '</td>'; $h .= '</tr>'; }
        $h .= '</tbody>';
        if (array_filter($totals, fn ($x) => $x !== null)) { $h .= '<tfoot><tr>'; foreach ($totals as $i => $t) $h .= '<td class="num">' . ($i === 0 ? ($lang === 'ar' ? 'الإجمالي' : 'Total') : ($t !== null ? number_format($t) : '')) . '</td>'; $h .= '</tr></tfoot>'; }
        // CSP forbids inline scripts → the print trigger is served from /print.js
        $h .= '</table><script src="/print.js"></script></body></html>';
        return response($h, 200, ['Content-Type' => 'text/html; charset=utf-8']);
    }
}
