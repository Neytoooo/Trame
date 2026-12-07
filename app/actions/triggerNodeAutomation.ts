'use server'

import { checkWorkflowIntegrity } from './workflowEngine'

/**
 * Legacy compatibility wrapper.
 * All automation logic is now unified inside app/actions/workflowEngine.ts.
 */
export async function triggerNodeAutomation(_sourceNodeId: string, chantierId: string) {
    return checkWorkflowIntegrity(chantierId)
}
