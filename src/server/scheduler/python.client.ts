/** The placer, on the phone: zenflow's Python steward ported to `src/steward`. Same contract as the HTTP client it replaces. */
import { learn, plan, type PlanRequest, type PlanResponse, type UpdateRequest } from "@/steward";

export class PythonClient {
  async plan(req: PlanRequest): Promise<PlanResponse> { return plan(req); }
  async update(req: UpdateRequest): Promise<{ learned: { a: number[]; b: number[] } }> { return { learned: learn(req) }; }
}
