import { createRouter, createWebHistory } from 'vue-router'

import ExamDelivery from '@/views/ExamDelivery.vue'
import PrintProofs from '@/views/PrintProofs.vue'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/print-proofs', name: 'print-proofs', component: PrintProofs },
    { path: '/exam-delivery', name: 'exam-delivery', component: ExamDelivery },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
