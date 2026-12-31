import type { CourseData } from "./types";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAsMarkdown(course: CourseData): void {
  const lines: string[] = [];
  lines.push(`# ${course.repo.owner}/${course.repo.repo} — Guided Crash Course`);
  lines.push("");
  lines.push(`- **URL:** ${course.repo.url}`);
  lines.push(`- **Difficulty:** ${course.difficulty}`);
  lines.push(`- **Entry Point:** \`${course.overview.entryPoint}\``);
  lines.push(`- **Generated:** ${course.generatedAt}`);
  lines.push("");
  lines.push(`## Overview`);
  lines.push(course.overview.summary);
  lines.push("");
  lines.push(`**Mental Model:** ${course.overview.mentalModel}`);
  lines.push("");

  if (course.languages && course.languages.length > 0) {
    lines.push(`## Coding Languages Used`);
    course.languages.forEach((l) => {
      lines.push(`- **${l.language}**${l.docsUrl ? ` ([Docs](${l.docsUrl}))` : ""}: ${l.whyUsed}`);
    });
    lines.push("");
  }

  if (course.modules && course.modules.length > 0) {
    lines.push(`## Key Modules`);
    course.modules.forEach((m) => {
      lines.push(`- **\`${m.name}\`** (${m.kind})${m.docsUrl ? ` ([Docs](${m.docsUrl}))` : ""}: ${m.purpose}`);
    });
    lines.push("");
  }

  lines.push(`## Reading Tour`);
  course.readingTour.forEach((stop, i) => {
    lines.push(`### ${i + 1}. ${stop.title} (\`${stop.file}\` L${stop.startLine}–${stop.endLine})`);
    lines.push(stop.explanation);
    lines.push("");
    lines.push(`> **Why this file next:** ${stop.whyItMatters}`);
    lines.push("");
    lines.push("```");
    lines.push(stop.codeSnippet);
    lines.push("```");
    lines.push("");
  });

  lines.push(`## Stack X-Ray`);
  lines.push(`| Tool | Category | Role | Why Used | What Was Skipped |`);
  lines.push(`| --- | --- | --- | --- | --- |`);
  course.stackXRay.forEach((item) => {
    lines.push(
      `| ${item.name} | ${item.category} | ${item.role} | ${item.whyUsed} | ${item.whatWasSkipped} |`
    );
  });
  lines.push("");

  lines.push(`## Execution Trace`);
  course.executionTrace.forEach((trace) => {
    lines.push(`### Action: ${trace.action}`);
    trace.steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. **\`${step.file}\` → \`${step.symbol}\`**`);
      lines.push(`   - Input: ${step.input}`);
      lines.push(`   - Transform: ${step.transform}`);
      lines.push(`   - Output: ${step.output}`);
    });
    lines.push("");
  });

  lines.push(`## Active Recall Quiz`);
  course.quiz.forEach((q, idx) => {
    lines.push(`### Q${idx + 1}. ${q.question}`);
    q.options.forEach((opt, oi) => {
      const mark = oi === q.answerIndex ? " (Answer)" : "";
      lines.push(`- ${opt}${mark}`);
    });
    lines.push(`\n*Explanation (\`${q.fileRef}\`):* ${q.explanation}`);
    lines.push("");
  });

  if (course.miniChallenge) {
    lines.push(`## Mini-Challenge: ${course.miniChallenge.title}`);
    lines.push(`- **Type:** ${course.miniChallenge.type}`);
    lines.push(`- **Prompt:** ${course.miniChallenge.prompt}`);
    lines.push(`- **Hint:** ${course.miniChallenge.hint}`);
    lines.push(`- **Target files:** ${course.miniChallenge.targetFiles.map((f) => `\`${f}\``).join(", ")}`);
    lines.push("");
  }

  lines.push(`## Rebuild Smaller (3-File Blueprint)`);
  course.rebuildBlueprint.forEach((bp, idx) => {
    lines.push(`### ${idx + 1}. \`${bp.file}\` — ${bp.purpose}`);
    bp.checklist.forEach((item) => {
      lines.push(`- [ ] ${item}`);
    });
    lines.push("");
  });

  downloadFile(
    `${course.repo.owner}-${course.repo.repo}-crash-course.md`,
    lines.join("\n"),
    "text/markdown;charset=utf-8"
  );
}

export function exportAsHtml(course: CourseData): void {
  const stopsHtml = course.readingTour
    .map(
      (s, i) => `
    <section class="card">
      <h3>${i + 1}. ${escapeHtml(s.title)}</h3>
      <div class="meta">${escapeHtml(s.file)} · L${s.startLine}–${s.endLine}</div>
      <p>${escapeHtml(s.explanation)}</p>
      <p class="why"><strong>Why next:</strong> ${escapeHtml(s.whyItMatters)}</p>
      <pre><code>${escapeHtml(s.codeSnippet)}</code></pre>
    </section>`
    )
    .join("\n");

  const stackRows = course.stackXRay
    .map(
      (t) => `
    <tr>
      <td><strong>${escapeHtml(t.name)}</strong></td>
      <td>${escapeHtml(t.category)}</td>
      <td>${escapeHtml(t.role)}</td>
      <td>${escapeHtml(t.whyUsed)}</td>
      <td>${escapeHtml(t.whatWasSkipped)}</td>
      <td>${t.docsUrl ? `<a href="${escapeHtml(t.docsUrl)}" target="_blank" rel="noreferrer">Docs</a>` : "—"}</td>
    </tr>`
    )
    .join("\n");

  const langsHtml = (course.languages || [])
    .map(
      (l) => `
    <div class="card">
      <strong>${escapeHtml(l.language)}</strong>${l.docsUrl ? ` · <a href="${escapeHtml(l.docsUrl)}" target="_blank" rel="noreferrer">Docs</a>` : ""}
      <p style="margin:6px 0 0;color:#d4d4d4;">${escapeHtml(l.whyUsed)}</p>
    </div>`
    )
    .join("\n");

  const modulesHtml = (course.modules || [])
    .map(
      (m) => `
    <tr>
      <td><code>${escapeHtml(m.name)}</code></td>
      <td>${escapeHtml(m.kind)}</td>
      <td>${escapeHtml(m.purpose)}</td>
      <td>${m.docsUrl ? `<a href="${escapeHtml(m.docsUrl)}" target="_blank" rel="noreferrer">Docs</a>` : "—"}</td>
    </tr>`
    )
    .join("\n");

  const tracesHtml = course.executionTrace
    .map(
      (tr) => `
    <div class="card">
      <h3>${escapeHtml(tr.action)}</h3>
      <ol>
        ${tr.steps
          .map(
            (st) => `
          <li>
            <strong>${escapeHtml(st.file)} → ${escapeHtml(st.symbol)}</strong>
            <div>Input: ${escapeHtml(st.input)}</div>
            <div>Transform: ${escapeHtml(st.transform)}</div>
            <div>Output: ${escapeHtml(st.output)}</div>
          </li>`
          )
          .join("\n")}
      </ol>
    </div>`
    )
    .join("\n");

  const quizHtml = course.quiz
    .map(
      (q, i) => `
    <div class="card">
      <h4>Q${i + 1}. ${escapeHtml(q.question)}</h4>
      <ul>${q.options.map((o, oi) => `<li>${oi === q.answerIndex ? "<strong>[✓] </strong>" : ""}${escapeHtml(o)}</li>`).join("")}</ul>
      <p class="meta">Ref: ${escapeHtml(q.fileRef)} — ${escapeHtml(q.explanation)}</p>
    </div>`
    )
    .join("\n");

  const rebuildHtml = course.rebuildBlueprint
    .map(
      (b, i) => `
    <div class="card">
      <h3>${i + 1}. ${escapeHtml(b.file)}</h3>
      <p>${escapeHtml(b.purpose)}</p>
      <ul>${b.checklist.map((c) => `<li>☐ ${escapeHtml(c)}</li>`).join("")}</ul>
    </div>`
    )
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(course.repo.owner)}/${escapeHtml(course.repo.repo)} — TeachThisRepo</title>
  <style>
    body { margin: 0; background: #000; color: #f5f5f5; font-family: ui-sans-serif, system-ui, sans-serif; line-height: 1.55; }
    main { max-width: 960px; margin: 0 auto; padding: 32px 20px 64px; }
    h1, h2, h3, h4 { margin: 0 0 8px; font-weight: 600; }
    h2 { margin-top: 32px; padding-bottom: 6px; border-bottom: 1px solid #262626; font-size: 18px; }
    .meta { color: #a3a3a3; font-size: 13px; font-family: ui-monospace, monospace; margin-bottom: 10px; }
    .card { border: 1px solid #262626; background: #0a0a0a; padding: 16px; margin-top: 12px; }
    .why { color: #d4d4d4; border-left: 2px solid #525252; padding-left: 10px; }
    pre { background: #050505; border: 1px solid #262626; padding: 12px; overflow-x: auto; font-family: ui-monospace, monospace; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 14px; }
    th, td { border: 1px solid #262626; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #111; color: #a3a3a3; font-weight: 500; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(course.repo.owner)}/${escapeHtml(course.repo.repo)}</h1>
    <div class="meta">Difficulty: ${escapeHtml(course.difficulty)} · Entry: ${escapeHtml(course.overview.entryPoint)} · ${escapeHtml(course.repo.url)}</div>
    <p>${escapeHtml(course.overview.summary)}</p>
    <p class="why"><strong>Mental model:</strong> ${escapeHtml(course.overview.mentalModel)}</p>

    <h2>Reading Tour</h2>
    ${stopsHtml}

    <h2>Stack X-Ray</h2>
    <table>
      <thead><tr><th>Tool</th><th>Category</th><th>Role</th><th>Why Used</th><th>What Was Skipped</th><th>Resource</th></tr></thead>
      <tbody>${stackRows}</tbody>
    </table>

    ${langsHtml ? `<h2>Coding Languages Used</h2>${langsHtml}` : ""}
    ${modulesHtml ? `<h2>Modules</h2><table><thead><tr><th>Module</th><th>Type</th><th>Purpose</th><th>Resource</th></tr></thead><tbody>${modulesHtml}</tbody></table>` : ""}

    <h2>Execution Trace</h2>
    ${tracesHtml}

    <h2>Active Recall Quiz</h2>
    ${quizHtml}

    <h2>Rebuild Smaller</h2>
    ${rebuildHtml}
  </main>
</body>
</html>`;

  downloadFile(
    `${course.repo.owner}-${course.repo.repo}-crash-course.html`,
    html,
    "text/html;charset=utf-8"
  );
}

export function exportAsJson(course: CourseData): void {
  const payload = JSON.stringify(
    {
      format: "teachthisrepo/v1",
      exportedAt: new Date().toISOString(),
      course,
    },
    null,
    2
  );
  downloadFile(
    `${course.repo.owner}-${course.repo.repo}-${course.difficulty}.teachthisrepo.json`,
    payload,
    "application/json;charset=utf-8"
  );
}

export function parseImportedJson(raw: string): CourseData {
  const parsed = JSON.parse(raw) as { format?: string; course?: CourseData } & Partial<CourseData>;
  const course = parsed.course && parsed.course.repo ? parsed.course : (parsed as CourseData);
  if (!course || !course.repo || !course.repo.owner || !course.repo.repo || !course.overview) {
    throw new Error("Invalid .teachthisrepo.json bundle.");
  }
  return course;
}
