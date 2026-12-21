'use client'

import type { Locale } from '@1vest/i18n'
import { CodeBlock, StatusBanner, Toast, Toasts } from '@1vest/ui'
import { useState } from 'react'

/**
 * « Exemple de réponse » (D3 v152 `BO-93-api`): the code, with « Copier »; once copied, the toast
 * « Code copié. », and a copy that failed is said in the page (the kit's CodeBlock).
 */
export function Example({
  code,
  texts,
  locale,
}: {
  code: string
  texts: { title: string; copied: string; failed: string }
  locale: Locale
}) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <>
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
      <CodeBlock
        code={code}
        title={texts.title}
        onCopied={() => {
          setFailed(false)
          setCopied(true)
        }}
        onCopyFailed={() => setFailed(true)}
        locale={locale}
      />
      <Toasts>
        {copied && (
          <Toast icon="check-circle" onClose={() => setCopied(false)} locale={locale}>
            {texts.copied}
          </Toast>
        )}
      </Toasts>
    </>
  )
}
