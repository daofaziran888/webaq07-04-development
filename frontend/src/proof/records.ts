export type Audience = '考生' | '内部'
export type ProofStatus = '待校' | '准印' | '退回'

export interface ProofInput {
  paper: string
  edition: string
  number: string
  body: string
  audience: Audience
  note: string
}

export interface Proof extends ProofInput {
  id: string
  status: ProofStatus
  enteredAt: string
}

const KEY = 'exam-proof-desk:print-proof-v1'

export function listProofs(): Proof[] {
  const value = localStorage.getItem(KEY)
  if (!value) return []
  const stored = JSON.parse(value) as Proof[]
  // 旧记录没有印次：保持原样，但在签发时必须补选印次，不能跨印次混排。
  return stored.map((proof) => ({ ...proof, edition: proof.edition ?? '' }))
}

function saveProofs(proofs: Proof[]): void {
  localStorage.setItem(KEY, JSON.stringify(proofs))
}

export function registerProof(input: ProofInput): Proof {
  const proof: Proof = {
    ...input,
    paper: input.paper.trim(),
    edition: input.edition.trim(),
    number: input.number.trim(),
    id: crypto.randomUUID(),
    status: '待校',
    enteredAt: new Date().toISOString(),
  }
  if (!proof.paper || !proof.edition || !proof.number || !proof.body.trim()) {
    throw new Error('请输入试卷号、印次、题号和校样正文')
  }
  saveProofs([...listProofs(), proof])
  return proof
}

export function markProof(id: string, status: Exclude<ProofStatus, '待校'>): void {
  const proofs = listProofs()
  const proof = proofs.find((entry) => entry.id === id)
  if (!proof) throw new Error('找不到该份校样')
  proof.status = status
  saveProofs(proofs)
}
