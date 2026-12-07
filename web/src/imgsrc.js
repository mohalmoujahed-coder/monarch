const BASE = import.meta.env.BASE_URL + 'img/'
const isUrl = n => typeof n === 'string' && (n.includes('/') || n.startsWith('data:'))
// bundled art-directed images by key, or uploaded media (merchant / admin) by URL
export const imgSrc = (name, size) => isUrl(name) ? name : `${BASE}${name}${size === 'sm' ? '-sm' : ''}.webp`
