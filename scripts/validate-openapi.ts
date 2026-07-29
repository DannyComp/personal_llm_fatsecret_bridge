import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { COMMIT_FIELDS } from "../src/schemas.js";

const files = ["openapi-basic.yaml", "openapi-localized.yaml"];
const expectedOperationIds = new Set([
  "health",
  "searchFoods",
  "getFood",
  "previewMeal",
  "commitMeal"
]);

for (const file of files) {
  const document = parse(await readFile(new URL(`../${file}`, import.meta.url), "utf8")) as {
    openapi?: string;
    servers?: unknown[];
    paths?: Record<string, Record<string, { operationId?: string }>>;
    components?: {
      securitySchemes?: { bridgeApiKey?: unknown };
      schemas?: Record<string, unknown>;
    };
  };
  if (!document.openapi?.startsWith("3.")) throw new Error(`${file}: OpenAPI 3 is required.`);
  if (!document.servers?.length) throw new Error(`${file}: at least one server is required.`);
  if (!document.components?.securitySchemes?.bridgeApiKey) {
    throw new Error(`${file}: bridgeApiKey security scheme is missing.`);
  }
  const operationIds = new Set<string>();
  for (const pathItem of Object.values(document.paths ?? {})) {
    for (const operation of Object.values(pathItem)) {
      if (operation.operationId) operationIds.add(operation.operationId);
    }
  }
  for (const expected of expectedOperationIds) {
    if (!operationIds.has(expected)) throw new Error(`${file}: missing ${expected}.`);
  }

  const schemas = document.components?.schemas ?? {};
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (typeof value !== "object" || value === null) return;
    const record = value as Record<string, unknown>;
    if (typeof record.$ref === "string") {
      if (!record.$ref.startsWith("#/")) {
        throw new Error(`${file}: unresolved or unsupported reference ${record.$ref}.`);
      }
      const target = record.$ref
        .slice(2)
        .split("/")
        .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
        .reduce<unknown>((current, part) => {
          if (typeof current !== "object" || current === null) return undefined;
          return (current as Record<string, unknown>)[part];
        }, document);
      if (target === undefined) {
        throw new Error(`${file}: unresolved reference ${record.$ref}.`);
      }
    }
    Object.values(record).forEach(visit);
  };
  visit(document);

  const commitEntry = schemas.CommitEntry as { required?: string[] } | undefined;
  if (
    !commitEntry?.required ||
    JSON.stringify(commitEntry.required) !== JSON.stringify([...COMMIT_FIELDS])
  ) {
    throw new Error(`${file}: CommitEntry required fields do not match the contract.`);
  }

  const serialized = JSON.stringify(document);
  if (
    file === "openapi-basic.yaml" &&
    (serialized.includes('"region"') || serialized.includes('"language"'))
  ) {
    throw new Error(`${file}: basic schema must not expose localization fields.`);
  }
}

process.stdout.write(`Validated ${files.join(" and ")}.\n`);
