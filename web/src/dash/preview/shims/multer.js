// multer stand-in: uploaded files become data URLs stored right in the database (no disk in the browser).
import { crypto } from './node'
export const UPLOADS = new Map()
export default function multer(opts = {}) {
  return {
    single: field => (req, res, next) => {
      const f = req.files && req.files[field]
      if (!f) return next()
      if (f.size > (opts.limits?.fileSize || Infinity)) { const e = new Error('too large'); e.code = 'LIMIT_FILE_SIZE'; e.status = 413; return next(e) }
      opts.fileFilter ? opts.fileFilter(req, f, (e, ok) => { if (ok) { const filename = crypto.randomBytes(10).toString('hex') + (f.originalname.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase(); req.file = { ...f, filename }; UPLOADS.set('/uploads/' + filename, f.dataUrl) } next(e) }) : next()
    },
  }
}
multer.diskStorage = o => o
