import fs from "node:fs";
import path from "node:path";

import ts from "typescript";

import { ur } from "@/lib/i18n/ur";

/**
 * Every piece of screen text must have an Urdu entry.
 *
 * English is the fallback, so a missing entry never breaks anything. It just
 * leaves one English phrase on an Urdu screen, and nobody notices until a
 * worker does. This finds them, and also any Urdu left behind by deleted text.
 *
 *   npm run audit:i18n
 */

const ROOTS = ["app", "components/domain", "lib/validation", "lib/actions"];
const LABEL_FILES = ["lib", "app", "components/domain"];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(p) && !/\.test\./.test(p)) out.push(p);
  }
  return out;
}

const hasLetters = (s: string) => /\p{L}/u.test(s);
const isText = (n: ts.Node): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);

const parse = (file: string) =>
  ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

function collect(): Set<string> {
  const keys = new Set<string>();

  for (const root of ROOTS) {
    for (const file of walk(root)) {
      if (file.includes(`app${path.sep}api`)) continue;
      const isServerMessages = !file.startsWith("app") && !file.startsWith("components");

      (function visit(node: ts.Node) {
        if (
          ts.isCallExpression(node) &&
          node.expression.getText() === "t" &&
          node.arguments[0] &&
          isText(node.arguments[0])
        ) {
          keys.add(node.arguments[0].text);
        }

        if (isServerMessages) {
          if (
            ts.isPropertyAssignment(node) &&
            /^(error|message)$/.test(node.name.getText()) &&
            isText(node.initializer) &&
            hasLetters(node.initializer.text)
          ) {
            keys.add(node.initializer.text);
          }
          if (
            file.includes("validation") &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression)
          ) {
            for (const arg of node.arguments) {
              if (isText(arg) && hasLetters(arg.text) && arg.text.includes(" ")) {
                keys.add(arg.text);
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      })(parse(file));
    }
  }

  // Lookup tables rendered through t(STATUS_LABEL[x]) or t(item.label).
  for (const root of LABEL_FILES) {
    for (const file of walk(root)) {
      (function visit(node: ts.Node) {
        if (
          ts.isVariableDeclaration(node) &&
          /LABEL|HELP/.test(node.name.getText()) &&
          node.initializer &&
          ts.isObjectLiteralExpression(node.initializer)
        ) {
          for (const p of node.initializer.properties) {
            if (ts.isPropertyAssignment(p) && isText(p.initializer)) {
              keys.add(p.initializer.text);
            }
          }
        }
        if (
          ts.isPropertyAssignment(node) &&
          /^(label|hint)$/.test(node.name.getText()) &&
          isText(node.initializer) &&
          hasLetters(node.initializer.text)
        ) {
          keys.add(node.initializer.text);
        }
        ts.forEachChild(node, visit);
      })(parse(file));
    }
  }

  return keys;
}

const placeholders = (s: string) =>
  (s.match(/\{\d+\}/g) ?? []).sort().join();

function main() {
  const keys = collect();

  if (process.argv.includes("--dump")) {
    console.log(JSON.stringify([...keys].sort(), null, 0));
    return;
  }

  const missing = [...keys].filter((k) => !(k in ur)).sort();
  const unused = Object.keys(ur).filter((k) => !keys.has(k)).sort();
  const broken = Object.keys(ur).filter(
    (k) => placeholders(k) !== placeholders(ur[k]!),
  );

  console.log(`${keys.size} strings, ${Object.keys(ur).length} Urdu entries.`);
  for (const k of missing) console.log(`  MISSING  ${k}`);
  for (const k of unused) console.log(`  UNUSED   ${k}`);
  for (const k of broken) console.log(`  BROKEN   ${k}`);

  if (missing.length || broken.length) process.exit(1);
  console.log("Every string has an Urdu translation.");
}

main();
