import {localStudio} from '../backend/vision24/local.mjs'
import {mailPlugin} from '../backend/event-mail.mjs'
import {brainPlugin} from '../backend/event-brain.mjs'
import { defineConfig } from 'vite'
const projectRoot = new URL('../', import.meta.url)
const server = {
  host: '127.0.0.1', port: 3005, strictPort: true,
  proxy: { '/api': 'http://127.0.0.1:8005' },
  fs: { allow: ['.', '../shared/eventCalendar.mjs', '../shared/privacy_patterns.json', '../shared/heritage_kb.json', '../shared/sources_registry.json'] }
}
export default defineConfig({ plugins:[localStudio(projectRoot),mailPlugin(projectRoot),brainPlugin(projectRoot)], server, preview: server })
