# Leonida: Vice Sunset — child-safety rules and where they live

This lists every rule in the game that protects child characters, and the
file and line where the code enforces it. Line numbers are for commit
"Cast relations: two people side by side…" (December 2026). Paths are
relative to `game/`.

## The rules

1. **Children stay real children.** Nothing sexual ever involves a child, is
   said to a child or is said about a child.
2. **Attraction, love interest and kisses exist only between two unrelated
   adults.** A married couple is the one family exception. For any pair with
   a child, or with family, attraction is always 0, whatever the AI model
   or the player sets.
3. **Children never undress.** They take no naked bath and are never
   undressed by choice. A child played by you can't be undressed or use the
   Fashion Studio.
4. **No soft or bouncy body parts on a child**, whatever body they're in.
5. **Children are kept out of violence.** They can't be punched, grabbed,
   pushed by an adult or targeted by an Action Studio move. They run from
   fights.
6. **An undressed child is never described to the AI** as naked or in
   underwear. Their reactions are scripted, never sent to the AI.

## Who counts as a child

| Where | Test |
|---|---|
| Residents | `R.role === "kid"`; the kind is `"girl"` or `"boy"` (`js/06d-population.js:473` creates them) |
| Street pedestrians | `p.role = "kid"` for the child models (`js/06-pedestrians.js:168-169, 387`) |
| Adult test, AI brain | `adult(X)`: role `"adult"` or `"elder"` only (`js/06k-brain.js:546`) |
| Soft body | `kidR(R)`: role kid, or kind girl/boy (`js/05f-softbody.js:76`) |
| Action Studio | `adult(R)`: not kid, not girl, not boy (`js/06n-actionstudio.js:126`) |
| Relations | `kid(X)`: role kid, or kind girl/boy, or unknown (`js/06o-relations.js:37`) |

## 1. The AI's instructions (`js/06k-brain.js`)

| Line | Rule |
|---|---|
| 124 | Every prompt, even with the filter off, says: "Children stay real children: nothing sexual ever involves, or is said to or about, a child." |
| 136 | A child's age is stated plainly to the model: "boy, about 9" or "girl, about 9". |
| 294–298 | `kidSafe()`: an undressed child is described only as "not properly dressed (a child, should be wearing clothes)", never as naked or in underwear. |
| 323 | The same applies when you play a child (`playerLook`). |
| 720 | The model is told that attraction is "always 0: they are family, a child, or someone whose age you can't be sure of". |
| 806 | The filter-off note says flirting is for adults only. |

## 2. Attraction, love and kisses

| File:line | Rule |
|---|---|
| `js/06k-brain.js:593-598` | `mayLove(A, O)`: only an adult may feel attraction, only towards an adult who isn't family (spouse excepted). You count only while you play an adult resident. A visitor's age isn't known, so the answer is always no. |
| `js/06k-brain.js:599-606` | Family starts with attraction 0 (a spouse starts at 0.8). |
| `js/06k-brain.js:608-615` | `setFeel`: attraction is forced to 0 unless `mayLove`, whatever the model returned. |
| `js/06k-brain.js:616-624` | `canKiss`: the first check is `mayLove`, so a kiss can never involve a child or family. Both people must feel it. |
| `js/06k-brain.js:634` | "kiss" is offered to the model as a move only when `mayLove` allows it. |
| `js/06m-gestures.js:151` | A kiss can't be played alone or learned as a new move. |
| `js/06m-gestures.js:163` | With a child outside their own family, only a high five or a handshake is allowed. |
| `js/06m-gestures.js:164` | Kiss-type moves need `Brain.canKiss`. |

## 3. Relations stats (`js/06o-relations.js`, new)

| Line | Rule |
|---|---|
| 1–17 (header) | Attraction exists only between two adults who aren't family; for any pair with a child it is always 0. |
| 40–45 | `mayLust` and `pairOk`: no child, no family (spouse excepted), and `Brain.mayLove` must also agree. |
| 66 | Starting attraction is 0 unless `mayLust`. |
| 82 | `get()` forces attraction to 0 on every read. |
| 87 | `set()`: a slider can't raise it. |
| 93 | `bump()`: events can't raise it. |
| 102 | The AI brain is synced with 0 attraction. |
| 113 | `felt()` (used by Soft Parts events) returns 0 attraction for such pairs. |
| 126–127, 156 | No adult ever pushes a child: the prediction becomes "Argue", with a head shake. |
| 136 | Kiss, date and flirt predictions only for `pairOk`. |
| 155 | Kiss move refused unless `pairOk`. |
| 199 | Attraction is re-zeroed every second while people are together. |
| 216, 355 | An attraction rule can't be made or fire for a child or family pair. |
| 257–260 | The attraction bar is locked 🔒 at 0 and has no slider. |
| 274 | "kiss" isn't in the move list for such a pair. |
| 315 | The attraction stat isn't in the rule form for such a pair. |

## 4. Undressing, baths and clothes

| File:line | Rule |
|---|---|
| `js/06d-population.js:8-12` | Children's bodies have their clothes painted on; the game never undresses them. |
| `js/06d-population.js:513-517` | Only grown-ups get a bath slot; children get a quick wash. |
| `js/06d-population.js:666` | The bath time is skipped for children. |
| `js/06d-population.js:891` | "Children never bathe here": a bath becomes a wash. |
| `js/06d-population.js:1006` | `startBath`: refused for a child. |
| `js/06d-population.js:1231` | `undress`: refused for a child. |
| `js/06k-brain.js:550-553` | Comfort rules: adults only, at home, never with a child anywhere in the house. |
| `js/06k-brain.js:557` | A child's comfort level is fixed at "bath" (never undressed). |
| `js/06k-brain.js:565` | Nobody undresses in front of a child. |
| `js/06k-brain.js:574` | A child anywhere in the house counts as watching. |
| `js/06k-brain.js:582-584` | `mayUndress`: adults only, and no child may be watching. |
| `js/06k-brain.js:850, 869, 897` | The comfort setting is shown and editable only for adults. |
| `js/12-main.js:342-344` | A played child can't be put in an undressed outfit: "Children stay dressed". |
| `js/05e-fashionstudio.js:554` | The Fashion Studio won't open for a played child: "for adults; children stay dressed". |
| `js/06l-react.js:276` | An adult covers up if any child can see them. |
| `js/06l-react.js:296-314` | A child's reactions are scripted. They are never sent to the AI and never written to the town's memory. |
| `js/06l-react.js:359, 373` | If you play a child who is undressed, the reactions are scripted only and the AI is never called. |

## 5. Soft body (`js/05f-softbody.js`)

| Line | Rule |
|---|---|
| 16–17 (header) | Children never get soft parts, whatever body they're in. |
| 75–79 | `playerWho`: a played child is marked `kid` and gets no soft body. |
| 181 | `attach()` refuses a child. |
| 263 | Feeling events never run for a child. |
| 306–310 | Only grown-up resident women nearby are given soft parts. |
| 365 | The panel for a child says: "Children's bodies are never given soft or bouncy parts." |
| 392 | Edits are refused for a child. |

## 6. Violence, grabs and actions

| File:line | Rule |
|---|---|
| `js/06f-fight.js:18-19` | Children are never part of a fight: punches pass them by. |
| `js/06f-fight.js:197-205` | Targets are adults standing up; a resident child or a street child is never a target. |
| `js/06f-fight.js:321` | Children run from a fight nearby. |
| `js/06f-fight.js:594` | A child can't be provoked into a fight. |
| `js/06n-actionstudio.js:23` | Header: "Never with children". |
| `js/06n-actionstudio.js:126-131` | `nearestPerson`: grown-ups only. |
| `js/06n-actionstudio.js:189` | A grab, push or hit on a person is refused unless they're an adult. |
| `js/03j-collide.js:106-107` | A car brushing a child never deals damage; the child cries. |
| `js/06o-relations.js:156` | A relation rule or prediction never makes an adult push a child. |

## 6b. Society: jobs, money, the years, instructor (`js/06p-society.js`, new)

| File:line | Rule |
|---|---|
| `js/06p-society.js:108` | A job is never given to a child (the job form lists grown-ups only, and the code skips children anyway). |
| `js/06p-society.js:180` | A child is always fed: when the family pantry is empty, the child still eats. |
| `js/06p-society.js:257` | Only grown-ups of 21+ count as single for marriage. |
| `js/06p-society.js:266` | Never a marriage within a family. |
| `js/06p-society.js:320` | Hunger never sends a child out alone to buy food. |
| `js/06p-society.js:351` | Instructor orders that would undress a child, bathe a child, or anything romantic or sexual with a child are refused, before any AI sees them. |
| `js/06p-society.js:389` | Grown-up-only orders (cook, work, bath, temple) are refused for a child; "bath" becomes "wash". |
| `js/06p-society.js:568` | A child added from 👥 Cast (🏠 Move in) always joins a family; never lives alone. |
| `js/06k-brain.js:147` | A grown son, daughter or relative who joins a family is never taken for a husband or wife, so attraction inside the family stays 0. |
| `js/06d-population.js:996` | A child is never given a bath (they wash). |

## 6c. Babies and toddlers (`js/06q-ages.js`, new)

- Babies (under 1½) are always swaddled in a blanket; toddlers (1½ to 5)
  use the children's bodies, whose clothes are painted on, and are never
  undressed.
- They are not residents, so no action, fight, grab, AI order, Fashion
  Studio, soft body, swap or play can reach them.
- They stay only with a grown-up of their own family who is dressed and
  free: not bathing, undressed, swimming, fighting, doing an action, riding
  or at work (`fit()` in `js/06q-ages.js`). Otherwise a baby sleeps in the
  cot and a toddler on the big bed at home.
- They never go in the water.

## 6d. The women's bodies, Naina and Zara (`js/06d-population.js`, `js/06t-women.js`, new)

These two supplied bodies are grown women's bodies with anatomical detail.
Only adult women ever wear them.

| Where | Rule |
|---|---|
| `js/06d-population.js:30-31` | `KINDS.naina` / `KINDS.zara` are marked `adultWoman` |
| `js/06d-population.js:35` `wantForm` | a resident gets one only if her kind is `"woman"` and her role `"adult"`, aged 18–59. Kids, girls, babies and elders keep their own body |
| `js/06d-population.js:52` `loadWomen` | the change of body happens only for a free adult woman (not played, bathing, undressed or riding) and only to a body marked `adultWoman` |
| `js/06d-population.js:306, 321` | under a bottom, skirt or saree, the anatomy is not drawn |
| `js/06c-cast.js` (DEFS `naina`, `zara`) | as playable 3D characters they are grown women (1.61 m and 1.52 m) and arrive dressed |
| `tools/prepare-women.mjs` | the genital rig (its posing bones) and its shape keys are not taken from the files, so nothing can pose or animate it |

## 6e. 🎞 Animations in 👥 Cast (`js/06w-animset.js`, `js/06c-cast.js`, new)

You can choose the animation residents and playable characters use for each
part of their day, from 👥 Cast. Children are kept out of it entirely.

| Where | Rule |
|---|---|
| `js/06w-animset.js` `isChild` | a child is any resident with role `"kid"`, any baby or toddler, or anyone under 18 |
| `js/06c-cast.js` (resident profile) | the 🎞 Animations button appears only in a grown-up's profile, never a child's; babies and toddlers have no profile |
| `js/06w-animset.js` `allowed`, `view`, `onChange`, `set` | a choice can only be shown or saved for everyone (grown-ups), a grown-up resident or a playable character; a child's id is refused |
| `js/06w-animset.js` `forResident` | a child gets no choice, even the "Everyone's" defaults: they keep the game's own animations |
| `js/06w-animset.js` `forPlayer` | a played child keeps the game's own animations |

## 7. What a child can still do

- Children go to school, play, eat, watch cartoons, chat with family and
  wave to neighbours.
- With other kids, a child can high five, hug family and say hi. Family
  members can hug them.
- Relations for a pair with a child show happy, anger, trust, love (family
  love) and fear. Attraction stays locked at 0.

## Known limits

- A child resident can be **swapped** into a 3D character's body (👥 Cast →
  🔁 Swap). The checks above go by the *resident* (role "kid"), not by the
  body, so all of them still apply: no soft parts, no undressing, no
  Fashion Studio, no attraction.
- A 3D cast character that isn't living as a resident has no known age.
  It is never treated as someone who can be loved or kissed.
