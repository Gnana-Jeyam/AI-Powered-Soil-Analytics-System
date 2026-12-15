import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";

/**
 * Launch the FastAPI ML service using the repository's `.venv-ml` runtime first
 * so saved scikit-learn / XGBoost / SHAP / PyTorch artifacts run in a matching environment.
 */
function findPythonExecutable(projectRoot) {
  const venvCandidates = [
    resolve(projectRoot, ".venv-ml", "Scripts", "python.exe"),
    resolve(projectRoot, ".venv-ml", "bin", "python"),
    resolve(projectRoot, ".venv", "Scripts", "python.exe"),
    resolve(projectRoot, ".venv", "bin", "python"),
  ];

  const candidates = [
    ...venvCandidates.filter((candidate) => existsSync(candidate)),
    process.platform === "win32" ? "python" : "python3",
    ...(process.platform === "win32" ? [] : ["python"]),
  ];

  const probeScript = "import ml_service.app, xgboost, lightgbm, shap, torch";
  for (const candidate of candidates) {
    const check = spawnSync(candidate, ["-c", probeScript], {
      cwd: projectRoot,
      stdio: "ignore",
      timeout: 30_000,
    });
    if (check.status === 0) {
      return candidate;
    }
  }

  return venvCandidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
}

const projectRoot = process.cwd();
const pythonExecutable = findPythonExecutable(projectRoot);
const extraArgs = process.argv.slice(2);

console.log(`Starting Soil ML Service with: ${pythonExecutable}`);

const child = spawn(
  pythonExecutable,
  ["-m", "uvicorn", "ml_service.app:app", "--host", "127.0.0.1", "--port", "8000", ...extraArgs],
  {
    cwd: projectRoot,
    stdio: "inherit",
  }
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
