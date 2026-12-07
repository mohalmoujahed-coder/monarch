// order matters: database + API runtime first, then the dashboard app
import { persist } from './runtime'
import 'PORTAL_MAIN'
import { mountBadge } from './badge'
document.getElementById('mp-splash')?.remove()
mountBadge(document.documentElement.dataset.portal, persist)
