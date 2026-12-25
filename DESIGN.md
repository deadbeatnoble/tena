# Design

## World

Ultramarine Folio. Tena is a facing-page reading desk: a cool mist ground, cobalt fields, and saffron citation tabs. Ask is a dedicated workspace with the conversation on one page and evidence on the facing page.

## Color

- Mist ground `#e7eef6`
- Elevated `#f4f8fc`
- Ink `#10203a`
- Cobalt `#163e8c` / deep `#0e2a66`
- Saffron `#c4840a` / soft `#f4e3b8`
- Card `#ffffff`

Cobalt owns the homepage hero. Saffron marks citations and the primary Ask action on cobalt.

## Type

- All text: Schibsted Grotesk
- Controls use a 12px corner radius. Cards and plates use 16px. Citation chips are fully rounded.

## Mark

Two facing chart plates with a gutter, chart rules, and a saffron citation tab. Works in monochrome; favicon sits on cobalt.

## Layout

- Every route uses the same mist header. Navigation is Home, Library, About, and Ask a question. The header stays pinned while the page scrolls.
- The homepage is a sequence of full-screen sections. One section fills the first view; scrolling moves to the next section. The last library section can grow past one screen so every guideline stays reachable.
- Ask uses a conversation column, evidence rail on desktop, and a sheet on smaller screens.
- Library documents read as catalog plates with a year spine.

## Motion

Message entry, streaming caret, and the evidence sheet use short ease-out transitions. The homepage hero uses a living chart object: facing plates, a scanning citation band, and a MUAC colour strip. The chart sequence lasts about 1.6 seconds and returns to its rest pose. Homepage sections snap into place. Moving between them is a 680ms facing-page turn: the outgoing spread stays readable while it recedes, the incoming spread rises into the desk, and the hero chart lags slightly behind the page. Reduced motion keeps the chart still and leaves section content fully visible.
