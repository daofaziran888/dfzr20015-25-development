import { createRouter, createWebHistory } from 'vue-router'

import ClearanceBoard from '@/views/ClearanceBoard.vue'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/clearance-board', name: 'clearance-board', component: ClearanceBoard },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
