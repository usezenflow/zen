/** The placer, on the phone: `src/steward`. Same contract as zenflow's HTTP client to its Python steward, which it replaces. */
import { learn, plan, type PlanRequest, type PlanResponse, type UpdateRequest } from "@/steward";

export class PythonClient {
  async plan(req: PlanRequest): Promise<PlanResponse> { return plan(req); }
  async update(req: UpdateRequest): Promise<{ learned: { a: number[]; b: number[] } }> { return { learned: learn(req) }; }
}
