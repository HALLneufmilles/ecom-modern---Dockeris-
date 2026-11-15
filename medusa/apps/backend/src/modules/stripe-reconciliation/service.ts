import { ContainerRegistrationKeys, MedusaService } from "@medusajs/framework/utils"
import { ReconciliationCheckpoint, ReconciliationPage, ReconciliationRecheck, ReconciliationIntent } from "./models/persistence"
import { ReconciliationPersistence, type Connection } from "./persistence"
import { RefundRecovery } from "./refund-recovery"
import { CartCompensation } from "./cart-compensation"

class StripeReconciliationModuleService extends MedusaService({ ReconciliationCheckpoint, ReconciliationPage, ReconciliationRecheck, ReconciliationIntent }) {
  readonly persistence: ReconciliationPersistence
  readonly refundRecovery: InstanceType<typeof RefundRecovery>
  readonly cartCompensation: CartCompensation
  constructor(container: Record<string, unknown>) {
    super(container)
    this.persistence = new ReconciliationPersistence(container[ContainerRegistrationKeys.PG_CONNECTION] as Connection)
    this.refundRecovery = new RefundRecovery(container[ContainerRegistrationKeys.PG_CONNECTION])
    this.cartCompensation = new CartCompensation(container[ContainerRegistrationKeys.PG_CONNECTION])
  }
  // No generated write path may bypass the locked persistence primitives.
  async createReconciliationCheckpoints(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async updateReconciliationCheckpoints(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async deleteReconciliationCheckpoints(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async softDeleteReconciliationCheckpoints(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async restoreReconciliationCheckpoints(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async createReconciliationPages(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async updateReconciliationPages(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async deleteReconciliationPages(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async softDeleteReconciliationPages(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async restoreReconciliationPages(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async createReconciliationRechecks(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async updateReconciliationRechecks(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async deleteReconciliationRechecks(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async softDeleteReconciliationRechecks(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async restoreReconciliationRechecks(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async createReconciliationIntents(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async updateReconciliationIntents(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async deleteReconciliationIntents(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async softDeleteReconciliationIntents(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
  async restoreReconciliationIntents(..._args: unknown[]): Promise<never> { throw new Error("Use reconciliation persistence primitives.") }
}
export default StripeReconciliationModuleService
