"use client";

import { useLayoutEffect, useRef, useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, LockIcon, SpinnerIcon } from "./Icons";
import { EXAMPLE_FOLDER, EXAMPLE_REPO_URL } from "@/lib/site";
import { folderSchema, repoUrlSchema, scanRequestSchema, type ScanField } from "@/lib/validation";

interface FieldErrors {
  url?: string;
  folder?: string;
}

const inputBase =
  "h-12 w-full rounded-[10px] border bg-surface px-3.5 font-mono text-[15px] text-foreground " +
  "placeholder:text-muted focus:outline-none focus:ring-2 disabled:bg-subtle";
const inputOk = "border-line-strong focus:border-foreground focus:ring-foreground/10";
const inputBad = "border-danger focus:border-danger focus:ring-danger/15";

const validateField = (field: ScanField, value: string): string | undefined => {
  const schema = field === "url" ? repoUrlSchema : folderSchema;
  const result = schema.safeParse(value);
  return result.success ? undefined : result.error.issues[0].message;
};

const ScanForm = () => {
  const router = useRouter();
  const urlRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  const [values, setValues] = useState({ url: "", folder: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  useLayoutEffect(() => {
    return () => setLoading(false);
  }, []);

  const handleChange = (field: ScanField, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const handleBlur = (field: ScanField) => {
    if (field === "url" && !values.url.trim()) return;
    setErrors((e) => ({ ...e, [field]: validateField(field, values[field]) }));
  };

  const fillExample = () => {
    setValues({ url: EXAMPLE_REPO_URL, folder: EXAMPLE_FOLDER });
    setErrors({});
    setFormError("");
    submitRef.current?.focus();
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError("");

    const parsed = scanRequestSchema.safeParse(values);
    if (!parsed.success) {
      const newErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "url" && !newErrors.url) {
          newErrors.url = issue.message;
        }
        if (field === "folder" && !newErrors.folder) {
          newErrors.folder = issue.message;
        }
      }
      setErrors(newErrors);

      if (newErrors.url) {
        urlRef.current?.focus();
      } else {
        folderRef.current?.focus();
      }
      return;
    }

    setErrors({});
    setLoading(true);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Scan failed. Please try again.");
      router.push(`/report/${data.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Scan failed. Please try again.");
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={loading}
      className="flex w-full max-w-190 flex-col gap-3.5 rounded-2xl border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-0 flex-[999_1_360px] flex-col gap-1.5">
          <label htmlFor="repo" className="text-sm font-semibold">GitHub repo URL</label>
          <input
            ref={urlRef}
            id="repo"
            name="url"
            type="url"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            required
            placeholder="https://github.com/owner/repo"
            value={values.url}
            onChange={(e) => handleChange("url", e.target.value)}
            onBlur={() => handleBlur("url")}
            aria-invalid={Boolean(errors.url)}
            aria-describedby={errors.url ? "repo-error" : undefined}
            className={`${inputBase} ${errors.url ? inputBad : inputOk}`}
            disabled={loading}
          />
          {errors.url && (
            <p id="repo-error" className="text-sm font-medium text-danger">{errors.url}</p>
          )}
        </div>

        {/* Optional folder field */}
        <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-1.5">
          <label htmlFor="folder" className="text-sm font-semibold">
            Folder <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            ref={folderRef}
            id="folder"
            name="folder"
            spellCheck={false}
            placeholder="src/"
            value={values.folder}
            onChange={(e) => handleChange("folder", e.target.value)}
            onBlur={() => handleBlur("folder")}
            aria-invalid={Boolean(errors.folder)}
            aria-describedby={errors.folder ? "folder-error" : "folder-hint"}
            className={`${inputBase} ${errors.folder ? inputBad : inputOk}`}
            disabled={loading}
          />
          {errors.folder ? (
            <p id="folder-error" className="text-sm font-medium text-danger">{errors.folder}</p>
          ) : (
            <p id="folder-hint" className="text-sm text-muted">Leave empty to scan the whole repo.</p>
          )}
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-1 text-sm text-muted">
        Not sure what to scan?
        <button
          type="button"
          onClick={fillExample}
          disabled={loading}
          className="min-h-11 font-medium text-link underline-offset-2 hover:underline disabled:opacity-70"
        >
          Try our example Express 4 app
        </button>
      </p>

      {formError && (
        <p role="alert" className="text-sm font-medium text-danger">{formError}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm text-muted">
          <LockIcon />
          Public repos only. Your code is parsed, never run.
        </span>
        <button
          ref={submitRef}
          type="submit"
          disabled={loading}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-primary px-5.5 font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-70"
        >
          {loading ? (
            <>
              <SpinnerIcon />
              Scanning…
            </>
          ) : (
            <>
              Scan repo
              <ArrowRightIcon />
            </>
          )}
        </button>
      </div>
    </form>
  );
};

export default ScanForm;
