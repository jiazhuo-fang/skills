# Story rules

## Master context before drafting

Read the user request and any existing brief first. Split the brief into user direction, must-fill requirements, and model proposals. Infer omitted high-level direction and show the reason. Do not ask the user for character appearance before drafting. A named poem needs the original text and author recorded before scenes are written. A classical Chinese poem such as 《静夜思》 defaults to Chinese and that poem's own imagery. Do not force the English picturebook defaults onto a request that never asked for English.

Then follow `content-creation.md`. Write audience analysis, director statement, floor plan, named characters and beat board before scenes. Do not treat a generic role label or an empty room as a finished design.

After the script is written, generate the story review, present the canvas, and wait for human confirmation. Fine-tune the brief or scenes whenever the user asks. Start image or video work only after that confirmation. Do not treat “start production” or “review after the result” as confirmation.

## Classical poem visualization

A classical poem film must keep the original lines and make the poem's physical logic visible.

- Confirm audience age before drafting. A 2–4-year-old film needs a readable world, a large visible action, and a cue a child can point to. Do not default a poem request to family co-reading.
- Write the six-sided audience analysis in `contentCreation` before choosing the protagonist. For ages 2–4, prefer a named figure with a readable silhouette over an unnamed traveler.
- Name period architecture in the visual bible: era, structure, window type and ground plane. A modern empty plaster room fails review. The floor plan must lock bed side, window, moon, ground light and home cue.
- Keep one continuous space unless the poem changes place. Lock bed side, window, moon and ground light. The next shot starts where the previous shot ended.
- Each shot needs shot size, camera angle, screen direction, floor marks, one large visible action, sound and an AI fallback. A brightening floor, a held gaze, a small lean or a slow bow is not enough.
- Put weather and ground facts where they belong. For 《静夜思》, the first line is 床前明月光. 疑是地上霜 is moonlight on the ground that looks like frost, then is recognized as moonlight. Frost is not indoor snow. 低头思故乡 needs a visible home cue.



## Select the audience before drafting

The existing 4–8-year-old profile remains available. When the request is for **Chinese children aged 24–36 months and their caregivers**, use the `china-toddler-2-3` profile and storyboard schemaVersion 3. Do not turn an existing older-child episode into a toddler story without the user's direction.

The child lives primarily in a Chinese-speaking environment; English is an additional, enjoyable sound linked to familiar people, objects and actions. Early multilingual exposure does **not** itself cause language delay. Keep responsive conversation in the family's comfortable language; never promise fluency, a vocabulary quota, or a developmental benefit from passive playback. Chinese subtitles and caregiver prompts are for the adult, not a reading task for a toddler.

Chinese health guidance recommends **no screen exposure below age three**. Treat video as a caregiver-facing creative/reference artifact; for the child prefer a real picture book/printed pictures, audio accompanying caregiver interaction, and play with real objects. Do not describe even a short video as recommended screen time or a substitute for shared play. If a family chooses screen media despite this guidance, do not claim that co-viewing or a short duration makes it risk-free.

## Creative brief: two users, one story

Before writing scenes, complete `creativeIntent` in the storyboard:

1. **Child need and caregiver need:** What familiar experience does the child recognise, and what low-effort help does the caregiver need? Avoid treating Chinese-speaking families as English-immersion households.
2. **Developmental goal:** Choose one observable aim in communication, emotional security, exploration or everyday habits. Specify a response such as pointing, looking, moving, asking or offering help. English exposure supports this aim; it is not a test of speech.
3. **English moment:** One short, natural phrase linked to a visible action, plus where the caregiver can reuse it with a real object. The child's reply may be in Chinese, English, a gesture or silence.
4. **Play engine:** A small question, visual surprise, mistake, anticipation or gentle reversal. Each repetition must reveal something new; repetition counts are editorial choices, not a universal threshold.
5. **Adult hand-off:** One short Chinese cue before, during and after the story, and one safe screen-free activity. The adult may point and ask in Chinese; English audio supplies a consistent pronunciation example.

## Story architecture and editorial gate

Use the 5-scene preset as a starting point, not a fixed limit: familiar setup → visible question/need → attempt with a new clue → small payoff → warm resolution. Maintain a legible cause-and-effect chain, recognizable characters and a reassuring ending. A small surprise should advance the developmental goal; don't insert flashcards, a vocabulary quiz or a moral lecture mid-story. Choose a familiar Chinese-family setting (home, park, food, bath, rain) when appropriate, without stereotyping every family or copying a protected picture book.

**Budget the whole episode before paying for shots.** For v3, `durationSeconds` is the minimum authored shot/acting target, not a loose estimate discarded when narration is short. Allocate `shot.pacing.setupSeconds`, `actionSeconds`, `reactionSeconds` to the full duration and optionally `shot.speechStartSeconds` to place the spoken line after an opening look/action. Total runtime is the sum of these shot budgets minus overlapping seams, plus any optional ending card. Do not select a fixed number of shots or force every shot into four seconds simply for credit efficiency. For Seedance 2.6 Flash, each shot keeps its own authored duration. The requested clip is 4–30 seconds; 30 seconds is the single-generation ceiling, not a target length. storyboard `story-plan` checks the configured model. Even a structurally valid 5-second scene may be crowded if several actions, speakers or location changes compete; simplify or split it.

Run `workflow.mjs story-plan` **before** story approval and again after real narration is recorded. Word-count/voice-rate estimates are uncertainty markers, not measured TTS durations. In the v3 workflow, record/import real audio before generating paid scene images so long lines can be revised without throwing away visuals. If actual narration expands a shot, review the new duration, visual holds, episode length and video-second grant; never silently compress speech or shorten the authored acting beat.

Before scene images or animation, perform a **human creative review**:

- Child: Does a 24–36-month-old have a reason to anticipate the next moment? Can the core action be inferred from the image and speech without reading subtitles? Is the tension small and resolved?
- Caregiver: Can they grasp the one goal and a Chinese-language way to join in quickly? Is the off-screen follow-up practical with an ordinary object?
- Education: Is the English phrase causally useful in the story, and can it be heard again in a real-life situation? Do not infer learning from simply finishing the clip.
- Production: Could a single shot show one primary action at this duration, with stable subject, props, geography and camera? Are speaker, starting pose, visible action and ending pose explicit?

Record a proposed child response and adult cue, then test with actual target families where possible: observe spontaneous pointing/action, caregiver usability and a later real-world reuse opportunity. Treat these as research signals, not certified learning outcomes. Automated validation checks only the structural contract.

## Delivery, hook and growth

Decide whether the film is a caregiver reference, a family picturebook, or a platform short for channels such as Douyin or Xiaohongshu. Show that choice on the story review. The opening beat must be visually understandable without waiting for a lecture. The ending should land on the story result and one reusable action or question. Do not add a vocabulary card as the default close. Cover title and first shot must agree, and captions must not hide the key action.

## General legacy story guidance

- One complete spoken idea per scene; for existing profiles 4–10 simple English words is a useful starting point, with 4–12 as a warning band. For toddlers, shorter is often better; actual narration timing governs duration.
- Write an original, visible emotional progression. Choose one learning goal per episode; reuse words only where the story naturally calls for them.
- Each English line must make sense aloud. Translate the intended meaning into natural Chinese. Keep focusWords and legacy keyword categories optional.
- Keep prompts free of embedded text. Avoid complex clauses, frightening conflict, moral lectures, brand references, purchase prompts and copied text.

## Evidence and scope

- China National Health Commission, [Early Childhood Development Service Guidelines (trial)](https://www.nhc.gov.cn/fys/c100078/202502/19c9c6dee0274d23822f313a99ae1779.shtml): responsive caregiving, play and under-three screen guidance.
- [Infant/Toddler Shared Reading Guide](https://cn-faxie.org.cn/webfile/upload/2024/12-20/12-03-3508521013623004.pdf), sections 5.3–7.3: 2–3-year-old story and reading characteristics.
- [AAP: Young Children Learning Multiple Languages](https://www.healthychildren.org/English/ages-stages/gradeschool/school/Pages/7-Myths-Facts-Bilingual-Children-Learning-Language.aspx): multilingual exposure does not itself cause language delay.
- [Review of pre-primary foreign-language learning](https://www.cambridge.org/core/journals/language-teaching/article/studies-on-preprimary-learners-of-foreign-languages-their-teachers-and-parents-a-critical-overview-of-publications-between-2000-and-2022/260DD8251445F8503D373D1E91DC2155): meaningful input, interaction and realistic expectations. This is not a guarantee of outcomes from a short video.
