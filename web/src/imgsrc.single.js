import D from './imgdata.json'
export const imgSrc = name => (typeof name === 'string' && (name.includes('/') || name.startsWith('data:'))) ? name : (D[name] || D['r-fine'])
