import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

const workingDirectory = process.cwd();
const frontendRoot =
  path.basename(workingDirectory) === "frontend"
    ? workingDirectory
    : path.join(workingDirectory, "frontend");
const manifestPaths = ["ti-cozel.json", "emoji.json", "music.json"].map((name) =>
  path.resolve(frontendRoot, "..", "backend", "app", "contests", name),
);
const binaryExtensions = /\.(?:woff2?|ttf|otf|png|jpe?g|gif|webp|ico|mp4|webm)$/i;

async function collectFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath)));
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

describe("Правильные ответы и исполнители не попадают во фронтенд", () => {
  async function loadSecrets(): Promise<string[]> {
    const answers: string[] = [];
    for (const manifestPath of manifestPaths) {
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
        questions: Array<{ answer: string; accepted?: string[]; artist?: string }>;
      };
      answers.push(
        ...manifest.questions
          .flatMap((question) => [
            question.answer,
            ...(question.accepted ?? []),
            question.artist ?? "",
          ])
          .filter((answer) => answer.trim().length > 0)
          .map((answer) => answer.toLowerCase()),
      );
    }
    return [...new Set(answers)];
  }

  async function expectNoAnswers(files: string[], answers: string[]): Promise<void> {
    for (const file of files) {
      const content = (await readFile(file, "utf8")).toLowerCase();
      for (const answer of answers) {
        if (content.includes(answer)) {
          throw new Error(
            `${path.relative(frontendRoot, file)} содержит ответ «${answer}»`,
          );
        }
      }
    }
  }

  it("исходники app, components, lib и public не содержат ответов и исполнителей", async () => {
    const answers = await loadSecrets();

    const directories = ["app", "components", "lib", "public"].map((name) =>
      path.join(frontendRoot, name),
    );
    const fileGroups = await Promise.all(directories.map((directory) => collectFiles(directory)));
    const files = fileGroups.flat().filter((file) => !binaryExtensions.test(file));

    await expectNoAnswers(files, answers);
  });

  it("собранный JS-бандл Next.js не содержит ответов и исполнителей", async () => {
    const answers = await loadSecrets();
    const staticDirectory = path.join(frontendRoot, ".next", "static");
    let files: string[];
    try {
      files = (await collectFiles(staticDirectory)).filter((file) =>
        /\.(?:js|json|html|css)$/i.test(file),
      );
    } catch {
      // Сборки может не быть (например, в чистом CI перед `npm run build`).
      return;
    }
    expect(files.length).toBeGreaterThan(0);
    await expectNoAnswers(files, answers);
  });
});
