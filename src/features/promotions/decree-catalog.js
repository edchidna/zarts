'use strict';

// Exact decree wording from the approved 27-entry promotion draft.
const PROMOTION_DECREE_TEMPLATES = Object.freeze({
  "main:battle_brother": {
    "promotionNumber": 1,
    "category": "Battle Line",
    "name": "Scout → Battle-Brother",
    "decreeTitle": "Elevation to Battle-Brother",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Battle-Brother**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your courage, discipline, and unwavering dedication, you are hereby elevated from Scout to Battle-Brother of the {{BROTHERHOOD}} .\n\nYou have proven yourself through the trials of the hunt, mastering the ways of reconnaissance and earning your place among the warriors of the Chapter. Today, you leave behind the mantle of an aspirant and stand as a fully initiated son of Chogoris.\n\nTake up your arms with pride, for you now bear the sacred duty of defending the Chapter's honor and carrying the legacy of Jaghatai Khan into battle.\n\nRide with the fury of the storm, strike with the speed of the wind, and let no foe stand before you.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "main:veteran": {
    "promotionNumber": 2,
    "category": "Battle Line",
    "name": "Veteran",
    "decreeTitle": "Elevation to Veteran",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Veteran**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional service, proven valor, and unwavering loyalty to the Chapter, you are hereby elevated to the rank of Veteran of the {{BROTHERHOOD}} .\n\nThrough countless trials and battles, you have demonstrated the skill, discipline, and strength worthy of the Chapter's most seasoned warriors. Your deeds have earned you the respect of your brothers and the distinction of standing among those entrusted with carrying the Chapter's legacy.\n\nYou are no longer merely a warrior of the hunt, but a seasoned son of Chogoris whose experience shall guide the younger generation and whose blade shall continue to bring ruin upon the enemies of the Imperium.\n\nWear this honor with pride. Let your deeds speak louder than your name, and may the Great Khan's spirit guide every ride into battle.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "officer:sergeant": {
    "promotionNumber": 3,
    "category": "Battle Line",
    "name": "Sergeant",
    "decreeTitle": "Elevation to Sergeant",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Sergeant**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your leadership, battlefield prowess, and unwavering dedication to the Chapter, you are hereby elevated to the rank of Sergeant of the {{BROTHERHOOD}} .\n\nThrough your deeds, you have demonstrated the discipline, courage, and tactical judgment befitting a leader of your brothers. You have proven yourself not only as a capable warrior but as one worthy of bearing the responsibility of guiding others into battle.\n\nFrom this day forward, you shall lead your squad with honor, inspire your brothers through action, and uphold the teachings of Jaghatai Khan. Remember that true leadership is not measured by the authority you command, but by the brothers who stand beside you and the victories you earn together.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "officer:veteran_sergeant": {
    "promotionNumber": 4,
    "category": "Battle Line",
    "name": "Veteran Sergeant",
    "decreeTitle": "Elevation to Veteran Sergeant",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Veteran Sergeant**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional leadership, distinguished service, and years of proven valor, you are hereby elevated to the esteemed rank of Veteran Sergeant of the {{BROTHERHOOD}} .\n\nYour years of command have demonstrated a level of discipline, wisdom, and battlefield mastery that few can attain. Through countless engagements, you have led your brothers through the fires of war, earning their trust and the respect of the Chapter.\n\nFrom this day forward, you shall stand as one of the Chapter's most experienced leaders, entrusted with passing down the teachings of the Great Khan and guiding the next generation of warriors. Let your experience shape those who follow, and let your leadership remain an example of the virtues expected of a true son of Chogoris.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "main:bladeguard_veteran": {
    "promotionNumber": 5,
    "category": "Battle Line",
    "name": "Bladeguard Veteran",
    "decreeTitle": "Elevation to Bladeguard Veteran",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Bladeguard Veteran**\n\n**{{MEMBER}}**\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional mastery of arms, unwavering courage, and distinguished service, you are hereby elevated to the esteemed rank of Bladeguard Veteran of the {{BROTHERHOOD}} .\n\nYour deeds upon the battlefield have proven you worthy of bearing the mantle of the Chapter's elite warriors. You have demonstrated not only the ferocity of the hunt but also the discipline, composure, and martial excellence required of those entrusted with safeguarding the Chapter's most sacred traditions.\n\nFrom this day forward, you shall stand among the Chapter's finest, wielding blade and shield in defense of your brothers and the honor of Chogoris. Let your presence be an unyielding wall against the enemies of the Imperium, and let your strikes carry the wrath of the Great Khan.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "main:sternguard_veteran": {
    "promotionNumber": 6,
    "category": "Battle Line",
    "name": "Sternguard Veteran",
    "decreeTitle": "Elevation to Sternguard Veteran",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Sternguard Veteran**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional marksmanship, battlefield experience, and unwavering service to the Chapter, you are hereby elevated to the esteemed rank of Sternguard Veteran of the {{BROTHERHOOD}} .\n\nThrough countless campaigns, you have perfected the art of war, demonstrating the precision, patience, and tactical mastery expected of the Chapter's most accomplished marksmen. Your experience and proven skill have earned you a place among those entrusted with carrying the Chapter's wisdom and martial traditions.\n\nFrom this day forward, you shall serve as an exemplar to your younger brothers, bringing death to the enemies of the Imperium through disciplined volleys and unerring precision. Let every shot find its mark, and let every battlefield bear witness to the skill of a true son of Chogoris.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "officer:lieutenant": {
    "promotionNumber": 7,
    "category": "Battle Line",
    "name": "Lieutenant",
    "decreeTitle": "Elevation to Lieutenant",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Lieutenant**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your distinguished leadership, tactical brilliance, and unwavering devotion to the Chapter, you are hereby elevated to the rank of Lieutenant of the {{BROTHERHOOD}} .\n\nThrough years of service and command, you have proven yourself worthy of greater responsibility, demonstrating the wisdom, courage, and strategic judgment required to lead warriors into the heart of battle. Your deeds have earned you the trust of your superiors and the respect of your brothers.\n\nFrom this day forward, you shall serve as an officer of the Chapter, entrusted with coordinating its warriors, guiding its Sergeants, and ensuring that the will of the Chapter is carried out upon the battlefield. Lead with the swiftness of the storm, command with the wisdom of experience, and uphold the legacy of Jaghatai Khan in all that you do.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "officer:khan": {
    "promotionNumber": 8,
    "category": "Battle Line",
    "name": "Khan",
    "decreeTitle": "Elevation to Khan",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Khan**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your extraordinary leadership, unwavering devotion, and exceptional service to the sons of Chogoris, you are hereby elevated to the esteemed title of Khan of the {{BROTHERHOOD}} .\n\nYour deeds have transcended those of an ordinary warrior. Through your victories, wisdom, and mastery of warfare, you have demonstrated the qualities of a true successor to the traditions of the Great Khan. You have earned not only the respect of your brothers but the distinction of commanding them in the name of the Chapter.\n\nFrom this day forward, you shall bear the mantle of a Khan, entrusted with leading your warriors into battle, preserving the traditions of Chogoris, and ensuring that the fury of the White Scars remains feared across the stars.\n\nMay your command be swift as the wind, your judgment as steadfast as the mountains, and your victories worthy of the legacy of Jaghatai Khan.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***\n\n\\--------------------------------------------------------------------------------------------------------------"
  },
  "auxiliary:techmarines:master_of_the_forge": {
    "promotionNumber": 9,
    "category": "Auxiliary",
    "name": "Master of the Forge",
    "decreeTitle": "Appointment as Master of the Forge",
    "template": "**PROMOTION DECREE**\n\n**Appointment as Master of the Forge**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional technical mastery, unwavering devotion, and distinguished service to the Chapter, you are hereby elevated to the esteemed position of Master of the Forge of the {{BROTHERHOOD}} .\n\nThrough years of diligent service to the Machine God and the Chapter, you have demonstrated unparalleled knowledge of sacred machinery, the discipline of the Omnissiah, and the ingenuity required to maintain the Chapter's instruments of war. Your dedication has earned you the trust of your brothers and the honor of overseeing the Chapter's technological might.\n\nFrom this day forward, you shall bear the responsibility of safeguarding the Chapter's armory, maintaining its war engines, and guiding your fellow Techmarines in the preservation of its sacred machinery. May your hands remain steadfast, your knowledge ever-growing, and your forge burn eternally in service to the sons of Chogoris.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:techmarines:forge_lord": {
    "promotionNumber": 10,
    "category": "Auxiliary",
    "name": "Forge Lord",
    "decreeTitle": "Appointment as Forge Lord",
    "template": "**PROMOTION DECREE**\n\n**Appointment as Forge Lord**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional craftsmanship, profound knowledge of the Machine God, and unwavering dedication to the sons of Chogoris, you are hereby elevated to the esteemed title of Forge Lord of the {{BROTHERHOOD}} .\n\nThrough years of devoted service, you have proven yourself a master of sacred machinery and a guardian of the Chapter's technological heritage. Your expertise, ingenuity, and leadership have distinguished you among the Techmarines, earning you the honor of overseeing the Chapter's forges and its instruments of war.\n\nFrom this day forward, you shall stand as one of the foremost custodians of the Chapter's martial legacy, guiding its Techmarines, preserving its war engines, and ensuring that every blade, weapon, and machine remains worthy of the Great Khan's warriors.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:techmarines:senior_techmarine": {
    "promotionNumber": 11,
    "category": "Auxiliary",
    "name": "Senior Techmarine",
    "decreeTitle": "Elevation to Senior Techmarine",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Senior Techmarine**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional technical expertise, distinguished service, and unwavering devotion to the Chapter, you are hereby elevated to the esteemed rank of Senior Techmarine of the {{BROTHERHOOD}} .\n\nThrough years of dedicated service to the Omnissiah, you have demonstrated exceptional mastery over sacred machinery, battlefield engineering, and the maintenance of the Chapter's instruments of war. Your knowledge and experience have distinguished you among your fellow Techmarines, earning you the respect and confidence of your brothers.\n\nFrom this day forward, you shall serve as a senior custodian of the Chapter's technological heritage, entrusted with mentoring aspiring Techmarines, overseeing critical repairs, and ensuring that the Chapter's war engines remain prepared for the endless campaigns ahead.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:techmarines:techmarine": {
    "promotionNumber": 12,
    "category": "Auxiliary",
    "name": "Techmarine",
    "decreeTitle": "Elevation to Techmarine",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Techmarine**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your technical aptitude, dedication, and successful devotion to the teachings of the Omnissiah, you are hereby appointed as a Techmarine of the {{BROTHERHOOD}} .\n\nHaving demonstrated the discipline and knowledge necessary to tend to the sacred machinery of the Chapter, you have earned the right to walk the path of the Forge. Your duties shall extend beyond the battlefield, for the strength of every warrior depends upon the weapons, armor, and war engines entrusted to your care.\n\nFrom this day forward, you shall safeguard the Chapter's armaments, maintain its war machines, and uphold the sacred rites of the Machine God. Let your craftsmanship serve your brothers, and let every engine you restore carry the fury of the Great Khan into battle.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n*For the Emperor and the Khan!*"
  },
  "auxiliary:techmarines:tech_aspirant": {
    "promotionNumber": 13,
    "category": "Auxiliary",
    "name": "Tech Aspirant",
    "decreeTitle": "Elevation to Tech Aspirant",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Tech Aspirant**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your dedication, technical aptitude, and willingness to serve the Chapter beyond the battlefield, you are hereby appointed as a Tech Aspirant of the {{BROTHERHOOD}} .\n\nYou have demonstrated the curiosity, discipline, and commitment necessary to begin the sacred path of the Forge. Though your knowledge of the Machine God remains in its early stages, you have shown the potential to one day become a guardian of the Chapter's sacred machinery.\n\nFrom this day forward, you shall undertake the teachings of the Omnissiah, learning the rites of maintenance, the intricacies of war engines, and the sacred responsibilities entrusted to the Chapter's Techmarines. Let patience sharpen your understanding, and let dedication guide your hands.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:stormseers:master_of_lore": {
    "promotionNumber": 14,
    "category": "Auxiliary",
    "name": "Master of Lore",
    "decreeTitle": "Appointment as Master of Lore",
    "template": "**PROMOTION DECREE**\n\n**Appointment as Master of Lore**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your profound knowledge, wisdom, and unwavering dedication to preserving the traditions of the Chapter, you are hereby appointed as Master of Lore of the {{BROTHERHOOD}} .\n\nThrough your studies and service, you have demonstrated an exceptional understanding of the Chapter's history, customs, doctrines, and the legacy of Jaghatai Khan. Your wisdom and commitment have earned you the distinction of becoming one of the foremost custodians of the Chapter's heritage.\n\nFrom this day forward, you shall safeguard the chronicles of Chogoris, preserve the deeds of fallen heroes, and ensure that the teachings of the Great Khan endure through generations of warriors. You shall serve as a keeper of knowledge, guiding your brothers through the wisdom of the past while preparing them for the trials of the future.\n\nMay your memory remain steadfast, your wisdom illuminate the path ahead, and your words preserve the glory of the White Scars.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:stormseers:high_stormseer": {
    "promotionNumber": 15,
    "category": "Auxiliary",
    "name": "High Stormseer",
    "decreeTitle": "Appointment as High Stormseer",
    "template": "**PROMOTION DECREE**\n\n**Appointment as High Stormseer**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your profound mastery of the Warp, spiritual wisdom, and unwavering devotion to the Great Khan, you are hereby elevated to the esteemed title of High Stormseer of the {{BROTHERHOOD}} .\n\nThrough years of communion with the tempestuous powers of the Warp, you have demonstrated exceptional command of the Librarius and the ancient Stormseer traditions of Chogoris. Your wisdom, foresight, and mastery of the psychic arts have distinguished you among your brethren, earning you the honor of guiding the Chapter's Stormseers.\n\nFrom this day forward, you shall stand as the foremost spiritual and psychic authority among the Chapter's Stormseers, entrusted with preserving their ancient teachings, guiding their successors, and wielding the tempest of the Warp against the enemies of the Imperium.\n\nMay the winds reveal what lies beyond the horizon, may the storm answer your call, and may the wisdom of Jaghatai Khan guide your every decision.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:stormseers:senior_stormseer": {
    "promotionNumber": 16,
    "category": "Auxiliary",
    "name": "Senior Stormseer",
    "decreeTitle": "Elevation to Senior Stormseer",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Senior Stormseer**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional psychic mastery, spiritual wisdom, and distinguished service to the Chapter, you are hereby elevated to the esteemed rank of Senior Stormseer of the {{BROTHERHOOD}} .\n\nThrough years of communion with the Warp and devotion to the ancient traditions of Chogoris, you have demonstrated remarkable control over the psychic arts and an unwavering understanding of the responsibilities borne by the Chapter's Stormseers. Your experience and wisdom have earned you the respect of your brethren and the confidence of your superiors.\n\nFrom this day forward, you shall serve as a guiding figure within the Librarius, entrusted with mentoring aspiring Stormseers, preserving the Chapter's ancient teachings, and guiding your brothers through the dangers of the Warp. Let your foresight illuminate the path of the hunt, and let your mastery of the tempest bring ruin upon the enemies of the Imperium.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:stormseers:stormseer": {
    "promotionNumber": 17,
    "category": "Auxiliary",
    "name": "Stormseer",
    "decreeTitle": "Elevation as Stormseer",
    "template": "**PROMOTION DECREE**\n\n**Elevation as Stormseer**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your psychic aptitude, spiritual discipline, and dedication to the traditions of Chogoris, you are hereby appointed as a Stormseer of the {{BROTHERHOOD}} .\n\nHaving demonstrated the potential and discipline required to wield the powers of the Warp, you have earned your place among the Chapter's spiritual guides and seers. You now walk the ancient path of those who interpret the winds of fate and harness the fury of the storm in service of the Great Khan.\n\nFrom this day forward, you shall serve as a guardian of the Chapter's spiritual traditions, guiding your brothers through the mysteries of the Warp and wielding your psychic gifts against the enemies of the Imperium. Let wisdom temper your power, and let discipline govern every vision.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:stormseers:storm_aspirant": {
    "promotionNumber": 18,
    "category": "Auxiliary",
    "name": "Storm Aspirant",
    "decreeTitle": "Elevation as Storm Aspirant",
    "template": "**PROMOTION DECREE**\n\n**Elevation as Storm Aspirant**\n\n{{MEMBER}}\n\nBy the authority of Chapter Command, the title of Storm Aspirant is hereby bestowed upon a worthy son of Chogoris.\n\nThis appointment marks the beginning of a sacred journey into the mysteries of the Librarius and the ways of the {{BROTHERHOOD}} . As a Storm Aspirant, the recipient shall undertake rigorous training under the guidance of experienced Stormseers, learning to discipline their psychic gifts, interpret the whispers of the winds, and harness the fury of the storm in service to the Chapter.\n\nMay the winds guide your path, may your mind remain steadfast, and may you one day command the storm in the name of the Great Khan.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:chaplains:voice_of_the_storm": {
    "promotionNumber": 19,
    "category": "Auxiliary",
    "name": "Voice of the Storm",
    "decreeTitle": "Appointment as Voice of the Storm",
    "template": "**PROMOTION DECREE**\n\n**Appointment as Voice of the Storm**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your unwavering dedication, eloquence, and profound understanding of the traditions of Chogoris, you are hereby appointed as the Voice of the Storm of the {{BROTHERHOOD}} .\n\nThrough your words and deeds, you have demonstrated the ability to inspire your brothers, preserve the teachings of the Great Khan, and embody the spirit of the Chapter. Your voice shall serve as a beacon of unity, carrying the wisdom, honor, and traditions of the White Scars to every warrior under the Chapter's banner.\n\nFrom this day forward, you shall bear the responsibility of representing the Chapter's ideals, delivering its decrees, preserving its heritage, and ensuring that the legacy of Jaghatai Khan remains alive in the hearts of his sons.\n\nLet your words carry the strength of thunder, your presence command respect, and your voice remind every warrior of the brotherhood to which they belong.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:chaplains:reclusiarch": {
    "promotionNumber": 20,
    "category": "Auxiliary",
    "name": "Reclusiarch",
    "decreeTitle": "Appointment as Reclusiarch",
    "template": "**PROMOTION DECREE**\n\n**Appointment as Reclusiarch**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your unwavering faith, spiritual devotion, and distinguished service to the Chapter, you are hereby elevated to the esteemed rank of Reclusiarch of the {{BROTHERHOOD}} .\n\nThrough years of devoted service to the Chapter's spiritual traditions, you have demonstrated exceptional wisdom, conviction, and mastery of the Chapter's sacred rites. Your dedication to preserving the teachings of Jaghatai Khan and strengthening the spiritual resolve of your brothers has earned you the respect and reverence befitting one of the Chapter's most senior Chaplains.\n\nFrom this day forward, you shall stand as a guardian of the Chapter's faith and traditions, guiding its Chaplains, preserving the sacred rites of Chogoris, and ensuring that every warrior remains steadfast in their duty to the Emperor and the Great Khan.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:chaplains:senior_chaplain": {
    "promotionNumber": 21,
    "category": "Auxiliary",
    "name": "Senior Chaplain",
    "decreeTitle": "Elevation to Senior Chaplain",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Senior Chaplain**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your unwavering faith, spiritual wisdom, and distinguished service to the sons of Chogoris, you are hereby elevated to the esteemed rank of Senior Chaplain of the {{BROTHERHOOD}} .\n\nThrough years of devoted service, you have demonstrated exceptional leadership in matters of faith, discipline, and spiritual guidance. Your dedication to preserving the Chapter's sacred traditions and strengthening the resolve of your brothers has earned you the respect and confidence of the Chapter.\n\nFrom this day forward, you shall serve as a senior guardian of the Chapter's spiritual well-being, entrusted with guiding fellow Chaplains, overseeing sacred rites, and ensuring that the teachings and traditions of Jaghatai Khan endure through generations of warriors.\n\nMay your words inspire courage, your faith remain unshaken, and your presence remind every son of Chogoris of the honor and duty they carry.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:chaplains:chaplain": {
    "promotionNumber": 22,
    "category": "Auxiliary",
    "name": "Chaplain",
    "decreeTitle": "Elevation to Chaplain",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Chaplain**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your unwavering faith, spiritual conviction, and dedication to the traditions of Chogoris, you are hereby appointed as a Chaplain of the {{BROTHERHOOD}} .\n\nThrough your devotion and service, you have demonstrated the discipline, wisdom, and steadfast belief required to guide the souls of your fellow battle-brothers. You have proven yourself worthy of becoming a spiritual guardian of the Chapter, entrusted with preserving its sacred traditions and strengthening the resolve of its warriors.\n\nFrom this day forward, you shall uphold the Chapter's rites, tend to the spiritual well-being of your brothers, and ensure that no warrior loses sight of his purpose amid the horrors of war. Let your words bring courage to the fallen, your teachings inspire the faithful, and your presence embody the unbreakable spirit of Chogoris.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:chaplains:judiciar": {
    "promotionNumber": 23,
    "category": "Auxiliary",
    "name": "Judiciar",
    "decreeTitle": "Elevation to Judiciar",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Judiciar**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your unwavering discipline, impartial judgment, and distinguished service to the Chapter, you are hereby appointed as a Judiciar of the {{BROTHERHOOD}} .\n\nThrough your deeds, you have demonstrated the resolve, composure, and conviction necessary to uphold the Chapter's sacred laws and traditions. You have proven yourself worthy of bearing the solemn responsibility of delivering judgment upon those who threaten the honor, discipline, and brotherhood of the sons of Chogoris.\n\nFrom this day forward, you shall serve as an instrument of the Chapter's justice, entrusted with enforcing its laws, preserving order among its warriors, and ensuring that no transgression goes unanswered. Let your blade be the final sentence, your judgment remain unclouded, and your presence remind every brother that honor is as sacred as victory.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:emchis:chief_emchi": {
    "promotionNumber": 24,
    "category": "Auxiliary",
    "name": "Chief Emchi",
    "decreeTitle": "Appointment as Chief Emchi",
    "template": "**PROMOTION DECREE**\n\n**Appointment as Chief Emchi**\n\n{{MEMBER}}\n\nBy the authority vested in the Chapter Command, and in recognition of your exceptional medical expertise, unwavering dedication, and distinguished service to the sons of Chogoris, you are hereby elevated to the esteemed position of Chief Emchi of the {{BROTHERHOOD}} .\n\nThrough years of devoted service to the Chapter, you have demonstrated unparalleled knowledge of battlefield medicine, the preservation of gene-seed, and the sacred responsibilities entrusted to the Apothecarion. Your skill, wisdom, and commitment to preserving the lives of your brothers have earned you the trust and respect of the Chapter.\n\nFrom this day forward, you shall serve as the foremost medical authority of the Chapter, overseeing the Apothecarion, guiding your fellow Emchis, and safeguarding the gene-seed of the sons of Jaghatai Khan. You shall ensure that those who fall upon the battlefield are honored, those who survive are restored, and the legacy of the Chapter endures through generations.\n\nMay your hands remain steady, your knowledge ever-growing, and your dedication unwavering in the face of war.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:emchis:senior_emchi": {
    "promotionNumber": 25,
    "category": "Auxiliary",
    "name": "Senior Emchi",
    "decreeTitle": "Elevation to Senior Emchi",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Senior Emchi**\n\n{{MEMBER}}\n\nBy the authority of Chapter Command, the distinguished rank of Senior Emchi is hereby conferred upon a worthy son of Chogoris.\n\nThis honor recognizes exceptional medical expertise, unwavering dedication, and faithful service to the White Scars Chapter. As a Senior Emchi, the recipient shall stand as a pillar of the {{BROTHERHOOD}} , guiding fellow Emchis, overseeing the treatment of wounded warriors, and safeguarding the sacred gene-seed entrusted to their care.\n\nMay your hands remain steady, your knowledge endure, and your service preserve the strength of the Chapter.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:emchis:emchi": {
    "promotionNumber": 26,
    "category": "Auxiliary",
    "name": "Emchi",
    "decreeTitle": "Elevation to Emchi",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Emchi**\n\n{{MEMBER}}\n\nBy the authority of Chapter Command, the esteemed appointment of Emchi is hereby bestowed upon a worthy son of Chogoris.\n\nThis honor recognizes dedication, medical proficiency, and an unwavering commitment to preserving the lives of the White Scars. As an Emchi, the recipient shall serve within the {{BROTHERHOOD}} , tending to wounded battle-brothers, assisting in the preservation of the Chapter's gene-seed, and ensuring that those who fall upon the battlefield may yet ride beneath the banner of the Great Khan.\n\nMay your hands bring healing, your spirit remain steadfast, and your service honor the blood of the Chapter.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  },
  "auxiliary:emchis:emchi_aspirant": {
    "promotionNumber": 27,
    "category": "Auxiliary",
    "name": "Emchi Aspirant",
    "decreeTitle": "Elevation to Emchi Aspirant",
    "template": "**PROMOTION DECREE**\n\n**Elevation to Emchi Aspirant**\n\n{{MEMBER}}\n\nBy the authority of Chapter Command, the title of Emchi Aspirant is hereby bestowed upon a worthy son of Chogoris.\n\nThis appointment recognizes a commitment to learning the sacred duties of the Apothecarion and serving the White Scars beyond the battlefield. As an Emchi Aspirant, the recipient shall begin their training under the guidance of experienced Emchis within the {{BROTHERHOOD}} , mastering the arts of battlefield medicine, the preservation of gene-seed, and the sacred responsibility of tending to their wounded brothers.\n\nMay this path forge both skill and wisdom, for the strength of the Chapter depends not only on those who fight, but also on those who preserve its warriors.\n\n*Signed,*\n\n{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}\n\n***For the Emperor and the Khan!***"
  }
});

module.exports = { PROMOTION_DECREE_TEMPLATES };
