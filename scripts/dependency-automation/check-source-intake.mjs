import { checkWorkspaceIntake } from "./check-workspace-intake.mjs";
const result = checkWorkspaceIntake();
console.log(
  `Terminal first-party source intake: ${result.chapters} governed chapters, ${result.digest}`,
);
