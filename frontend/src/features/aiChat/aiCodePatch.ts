import { buildSetCodeToolResult, describeCodePayload } from './aiContextPacking'

export interface CodeReplacement {
  find: string
  replace: string
  replace_all?: boolean
}

export interface ApplyCodePatchArgs {
  expected_code_hash?: string
  replacements?: CodeReplacement[]
}

export function applyCodePatch(currentCode: string, args: ApplyCodePatchArgs): {
  ok: boolean
  code: string
  message: string
} {
  const expectedHash = typeof args.expected_code_hash === 'string' ? args.expected_code_hash : undefined
  const currentDescriptor = describeCodePayload(currentCode)
  if (expectedHash && expectedHash !== currentDescriptor.hash) {
    return {
      ok: false,
      code: currentCode,
      message: JSON.stringify({
        status: 'error',
        error: 'code_hash_mismatch',
        current_hash: currentDescriptor.hash,
        expected_hash: expectedHash,
        hint: 'Call get_current_code and retry the patch against the current editor code.',
      }),
    }
  }

  const replacements = Array.isArray(args.replacements) ? args.replacements : []
  if (replacements.length === 0) {
    return {
      ok: false,
      code: currentCode,
      message: JSON.stringify({
        status: 'error',
        error: 'no_replacements',
      }),
    }
  }

  let nextCode = currentCode
  let applied = 0

  for (let index = 0; index < replacements.length; index += 1) {
    const replacement = replacements[index]
    if (!replacement || typeof replacement.find !== 'string' || typeof replacement.replace !== 'string') {
      return {
        ok: false,
        code: currentCode,
        message: JSON.stringify({
          status: 'error',
          error: 'invalid_replacement',
          index,
        }),
      }
    }

    if (!replacement.find) {
      return {
        ok: false,
        code: currentCode,
        message: JSON.stringify({
          status: 'error',
          error: 'empty_find',
          index,
        }),
      }
    }

    if (!nextCode.includes(replacement.find)) {
      return {
        ok: false,
        code: currentCode,
        message: JSON.stringify({
          status: 'error',
          error: 'find_not_found',
          index,
          find_preview: replacement.find.slice(0, 160),
          current_hash: describeCodePayload(nextCode).hash,
        }),
      }
    }

    if (replacement.replace_all) {
      const before = nextCode
      nextCode = nextCode.split(replacement.find).join(replacement.replace)
      applied += before.split(replacement.find).length - 1
    } else {
      nextCode = nextCode.replace(replacement.find, replacement.replace)
      applied += 1
    }
  }

  return {
    ok: true,
    code: nextCode,
    message: JSON.stringify({
      status: 'ok',
      applied_replacements: applied,
      ...JSON.parse(buildSetCodeToolResult(nextCode)),
    }),
  }
}
