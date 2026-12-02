import { Bar, Prompt, Stage, Window, type Act } from '../../kit'
import card from './card.png'
import './edit.css'

// "Edit one line, the world changes." The editor is the hero, corner bleed.
// Beats: type the line, save, the terminal paints the card, the painted card
// lands on the editor's lower edge and stays. The loop resets with an undo.
// Real words: the file name, the project block being edited, two terminal lines.

type S = { typed: string; saved: boolean; terminal: boolean; run: number; card: boolean }
const LINE = 'A creative harness that creatives trust.'
const initial: S = { typed: '', saved: false, terminal: false, run: 0, card: false }
const POSTER: S = { typed: LINE, saved: true, terminal: false, run: 2, card: true }

async function script(a: Act<S>) {
  await a.wait(700)
  await a.move('what')
  await a.click()
  await a.wait(200)
  await a.type('typed', LINE)
  await a.wait(400)
  await a.key('cmd+s')
  await a.set({ saved: true })
  await a.wait(500)
  await a.set({ terminal: true })
  await a.wait(500)
  await a.set({ run: 1 })
  await a.wait(1100)
  await a.set({ run: 2 })
  await a.wait(350)
  await a.set({ card: true, terminal: false })
  await a.move('rest')
  await a.wait(3200)
  await a.key('cmd+z')
  await a.set({ card: false, terminal: false })
  await a.wait(400)
  await a.set({ ...initial })
  await a.move('rest')
  await a.wait(500)
}

const FILLER: [number, number][] = [[2, 120], [2, 160], [4, 90], [4, 210], [4, 140]]

export default function FolioEdit() {
  return (
    <Stage width={720} height={446} compact={{ below: 600, width: 358, height: 420 }} initial={initial} poster={POSTER} script={script} cursor={{ at: { wide: { x: 300, y: 400 }, compact: { x: 250, y: 300 } } }} className="fe">
      {(s) => (
        <>
          <Window title="projects.js — folio-2026" className="fe-editor" receded={s.terminal}>
            <div className="fe-code">
              {FILLER.slice(0, 2).map(([indent, w], i) => (
                <div key={i} className="fe-line"><span className="fe-n">{i + 1}</span><Bar w={w} h={6} tone={2} style={{ marginLeft: indent * 8 }} /></div>
              ))}
              <div className="fe-line"><span className="fe-n">3</span><span><span className="k">project</span>(<span className="s">'sloosh'</span>, {'{'}</span></div>
              <div className="fe-line"><span className="fe-n">4</span><span className="fe-i"><span className="p">title</span>: <span className="s">'Sloosh'</span>,</span></div>
              <div className="fe-line"><span className="fe-n">5</span><span className="fe-i"><span className="p">color</span>: <span className="s">'#ffd21f'</span>, <span className="p">emoji</span>: [<span className="s">'🐤'</span>],</span></div>
              <div className="fe-line" data-active={!s.saved || undefined}><span className="fe-n">6</span><span className="fe-i" data-target="what" data-cursor="ibeam"><span className="p">what</span>: <span className="s">'{s.typed}{!s.saved && <span className="fe-caret" />}'</span>,</span></div>
              <div className="fe-line"><span className="fe-n">7</span><span>{'}'}),</span></div>
              {FILLER.slice(2).map(([indent, w], i) => (
                <div key={i} className="fe-line"><span className="fe-n">{i + 8}</span><Bar w={w} h={6} tone={2} style={{ marginLeft: indent * 8 }} /></div>
              ))}
            </div>
          </Window>

          <Window chrome="terminal" title="folio-2026 — zsh" className="fe-term" data-show={s.terminal || undefined}>
            <Prompt path="~/folio-2026">npm run cards</Prompt>
            <div className="dim" data-show={s.run >= 1 || undefined}>painting 39 cards…</div>
            <div className="ok" data-show={s.run >= 2 || undefined}>✓ sloosh-1.png</div>
          </Window>

          <figure className="fe-card" data-show={s.card || undefined}>
            <img src={card} alt="" />
          </figure>
          <span data-target="rest" style={{ position: 'absolute', left: 300, top: 400 }} />
        </>
      )}
    </Stage>
  )
}
