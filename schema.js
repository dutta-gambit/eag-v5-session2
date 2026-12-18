// Minimal JSON Schema validator (draft-07 subset).
// Supports: type, required, properties, additionalProperties, items,
// minItems, maxItems, minLength, maxLength, minimum, maximum, enum.
// Returns { valid, errors: [{ path, message }] }

const TYPE_CHECKS = {
  object: (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  array: (v) => Array.isArray(v),
  string: (v) => typeof v === "string",
  integer: (v) => Number.isInteger(v),
  number: (v) => typeof v === "number" && Number.isFinite(v),
  boolean: (v) => typeof v === "boolean",
  null: (v) => v === null,
};

export function validate(value, schema, path = "$") {
  const errors = [];

  if (schema.type) {
    const check = TYPE_CHECKS[schema.type];
    if (!check) {
      errors.push({ path, message: `unknown schema type "${schema.type}"` });
      return { valid: false, errors };
    }
    if (!check(value)) {
      errors.push({
        path,
        message: `expected ${schema.type}, got ${describe(value)}`,
      });
      return { valid: false, errors };
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    errors.push({
      path,
      message: `expected one of ${JSON.stringify(schema.enum)}, got ${JSON.stringify(value)}`,
    });
  }

  if (typeof value === "string") {
    if (schema.minLength != null && value.length < schema.minLength) {
      errors.push({ path, message: `string shorter than minLength ${schema.minLength} (got ${value.length})` });
    }
    if (schema.maxLength != null && value.length > schema.maxLength) {
      errors.push({ path, message: `string longer than maxLength ${schema.maxLength} (got ${value.length})` });
    }
  }

  if (typeof value === "number") {
    if (schema.minimum != null && value < schema.minimum) {
      errors.push({ path, message: `number below minimum ${schema.minimum} (got ${value})` });
    }
    if (schema.maximum != null && value > schema.maximum) {
      errors.push({ path, message: `number above maximum ${schema.maximum} (got ${value})` });
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) {
      errors.push({ path, message: `array shorter than minItems ${schema.minItems} (got ${value.length})` });
    }
    if (schema.maxItems != null && value.length > schema.maxItems) {
      errors.push({ path, message: `array longer than maxItems ${schema.maxItems} (got ${value.length})` });
    }
    if (schema.items) {
      value.forEach((item, i) => {
        errors.push(...validate(item, schema.items, `${path}[${i}]`).errors);
      });
    }
  }

  if (TYPE_CHECKS.object(value)) {
    for (const key of schema.required || []) {
      if (!(key in value)) {
        errors.push({ path: `${path}.${key}`, message: "required property missing" });
      }
    }
    const props = schema.properties || {};
    for (const [key, child] of Object.entries(value)) {
      if (props[key]) {
        errors.push(...validate(child, props[key], `${path}.${key}`).errors);
      } else if (schema.additionalProperties === false) {
        errors.push({ path: `${path}.${key}`, message: "additional property not allowed" });
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function describe(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

// Semantic checks the schema can't express: tab IDs must exist in the input set.
export function validateAgainstTabs(plan, tabs) {
  const errors = [];
  const known = new Set(tabs.map((t) => t.id));

  plan.groups.forEach((g, i) => {
    g.tabIds.forEach((id, j) => {
      if (!known.has(id)) {
        errors.push({ path: `$.groups[${i}].tabIds[${j}]`, message: `tab id ${id} does not exist` });
      }
    });
  });

  plan.close.forEach((c, i) => {
    if (!known.has(c.tabId)) {
      errors.push({ path: `$.close[${i}].tabId`, message: `tab id ${c.tabId} does not exist` });
    }
  });

  return { valid: errors.length === 0, errors };
}

export function formatErrors(errors) {
  return errors.map((e) => `- ${e.path}: ${e.message}`).join("\n");
}
