import type { Request, Response, NextFunction } from "express";
import { z, type ZodType } from "zod";
import { logger } from "../utils/logger.ts";

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validate(schemas: Schemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    for (const key of ["body", "query", "params"] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (!result.success) {
        // Field names and rules only, never the submitted values.
        logger.warn(
          {
            method: req.method,
            path: req.path,
            issues: result.error.issues.slice(0, 5).map((i) => ({
              field: i.path.join("."),
              code: i.code,
            })),
          },
          "Request failed validation",
        );
        return res.status(400).json({
          error: result.error.issues[0]?.message || "Validation failed",
          details: z.flattenError(result.error).fieldErrors,
        });
      }
      // Hand on only what the schema accepted: unknown fields must not reach handlers, which
      // may spread the body into a database write (e.g. a "role" field on a profile update).
      if (key === "body") {
        req.body = result.data;
        continue;
      }
      // req.query / req.params getters are read-only in Express 5; replace their contents in place.
      const target = req[key] as Record<string, unknown>;
      const accepted =
        result.data && typeof result.data === "object"
          ? (result.data as Record<string, unknown>)
          : {};
      for (const field of Object.keys(target)) if (!(field in accepted)) delete target[field];
      Object.assign(target, accepted);
    }
    next();
  };
}
