/** A name for a file about a venue, without its ending: the venue, what is in the file, and the time. */
export function fileName(venue = '', what = '') {
  const slug =
    venue
      .trim()
      .replace(/[^\w-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'preflight'
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
  return [slug, what, stamp].filter(Boolean).join('-')
}

/** Saves data as a file, the way a browser downloads a link. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the browser a moment to start the download before releasing the data.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
