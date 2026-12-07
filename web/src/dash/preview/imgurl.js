// offline preview: bundled images are embedded as data URIs
import D from '../../imgdata.json'
export default v => D[v] || D['r-fine'] || ''
