import { Stage, Window } from '../../kit'
import desktop from './desktop.jpg'
import './devices.css'

// Pinned, bottom bleed: the folio in a browser, inset one gutter from the top
// and sides of a dark ground, running off the bottom. Real words: the address.

export default function FolioDevices() {
  return (
    <Stage width={880} height={590} compact={{ below: 600, width: 358, height: 300 }} className="fd">
      {() => (
        <Window url="saitec.github.io/folio-2026" nav className="fd-window">
          <img className="fd-shot" src={desktop} alt="" />
        </Window>
      )}
    </Stage>
  )
}
