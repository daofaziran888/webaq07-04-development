import { proofHTML } from './content'
import type { Proof } from './records'

/** 只签发「本卷 + 本印次」的考生准印题，另一印次同号题不混入。 */
export function printableProofs(proofs: Proof[], paper: string, edition: string): Proof[] {
  return proofs.filter(
    (proof) =>
      proof.paper === paper
      && proof.edition === edition
      && proof.audience === '考生'
      && proof.status === '准印',
  )
}

export function buildPrintDocument(proofs: Proof[], paper: string, edition: string): string {
  const document = window.document.implementation.createHTMLDocument(`考生校样 ${paper} ${edition}`)
  const heading = document.createElement('h1')
  heading.textContent = `考生校样 ${paper}（${edition}）`
  document.body.append(heading)
  for (const proof of printableProofs(proofs, paper, edition)) {
    const section = document.createElement('section')
    const number = document.createElement('h2')
    number.textContent = `第 ${proof.number} 题`
    const body = document.createElement('div')
    body.innerHTML = proofHTML(proof.body)
    section.append(number, body)
    document.body.append(section)
  }
  document.documentElement.lang = 'zh-CN'
  return '<!doctype html>\n' + document.documentElement.outerHTML
}

export function downloadPrintDocument(proofs: Proof[], paper: string, edition: string): void {
  const url = URL.createObjectURL(new Blob([buildPrintDocument(proofs, paper, edition)], { type:'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `proof-${paper}-${edition}.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
