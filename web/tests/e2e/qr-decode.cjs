const { PNG } = require('pngjs'); const jsQR = require('jsqr'); const fs = require('fs')
const png = PNG.sync.read(fs.readFileSync(process.argv[2])); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
console.log(r ? 'DECODED: ' + r.data : 'NOT DECODED')
