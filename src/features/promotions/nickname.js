'use strict';

const FRONT_TITLES = Object.freeze([
  { role: 'officerLieutenant', label: '[Lt.]', source: 'rankRoles' },
  { role: 'officerSergeant', label: 'Sgt.', source: 'rankRoles' },
  { role: 'officerVeteranSergeant', label: 'Vet.Sgt.', source: 'rankRoles' },
  { role: 'veteran', label: 'Vet.', source: 'rankRoles' },
  { role: 'bladeguardVeteran', label: 'Bladeguard', source: 'rankRoles' },
  { role: 'sternguardVeteran', label: 'Sternguard', source: 'rankRoles' },
  { role: 'battleBrother', label: 'Brother', source: 'rankRoles' },
  { role: 'scout', label: 'Scout', source: 'rankRoles' },
  { department: 'techmarines', role: 'masterOfTheForge', label: 'Iron Khan' },
  { department: 'techmarines', role: 'forgeLord', label: 'Forge Lord' },
  { department: 'techmarines', role: 'seniorTechmarine', label: 'Senior Techmarine' },
  { department: 'techmarines', role: 'techmarine', label: 'Techmarine' },
  { department: 'techmarines', role: 'techAspirant', label: 'Tech Aspirant' },
  { department: 'stormseers', role: 'masterOfLore', label: 'Chief Stormseer' },
  { department: 'stormseers', role: 'highStormseer', label: 'High Stormseer' },
  { department: 'stormseers', role: 'seniorStormseer', label: 'Senior Stormsee' },
  { department: 'stormseers', role: 'stormseer', label: 'Stormseer' },
  { department: 'stormseers', role: 'stormAspirant', label: 'Storm Aspirant' },
  { department: 'chaplains', role: 'voiceOfTheStorm', label: 'Voice of the Storm' },
  { department: 'chaplains', role: 'reclusiarch', label: 'Reclusiarch' },
  { department: 'chaplains', role: 'seniorChaplain', label: 'Senior : Chaplain' },
  { department: 'chaplains', role: 'chaplain', label: 'Lord Chaplain' },
  { department: 'chaplains', role: 'judiciar', label: 'Judiciar' },
  { department: 'emchis', role: 'chiefEmchi', label: 'Chief Emchi' },
  { department: 'emchis', role: 'seniorEmchi', label: 'Senior Emchi' },
  { department: 'emchis', role: 'emchi', label: 'Emchi' },
  { department: 'emchis', role: 'emchiAspirant', label: 'Emchi Aspirant' }
]);

const LAST_TITLES = Object.freeze([
  { role: 'officerKhan', label: 'Khan', source: 'rankRoles' },
  { role: 'spearpoint', label: '[1st Br.]', source: 'brotherhoodRoles' },
  { role: 'firefist', label: '[2nd Br.]', source: 'brotherhoodRoles' },
  { role: 'eagle', label: '[3rd Br]', source: 'brotherhoodRoles' },
  { role: 'windspeaker', label: '[10th Br.]', source: 'brotherhoodRoles' }
]);

function getConfiguredRoleId(config, item) {
  if (item.source === 'rankRoles') return config.rankRoles?.[item.role] || null;
  if (item.source === 'brotherhoodRoles') return config.brotherhoodRoles?.[item.role] || null;
  return config.auxiliaryRoles?.[item.department]?.[item.role] || null;
}

function getHeldTitles(member, config, definitions) {
  return definitions.filter(item => {
    const roleId = getConfiguredRoleId(config, item);
    return roleId && member.roles.cache.has(roleId);
  });
}

function removePreviousTitles(displayName) {
  let name = String(displayName || '').trim();

  const frontPrefixes = FRONT_TITLES
    .map(item => item.label)
    .concat(['Lt.'])
    .sort((a, b) => b.length - a.length);

  for (const prefix of frontPrefixes) {
    if (name === prefix) {
      name = '';
      break;
    }
    if (name.startsWith(prefix + ' ')) {
      name = name.slice(prefix.length).trimStart();
      break;
    }
  }

  const suffixes = LAST_TITLES
    .map(item => item.label)
    .sort((a, b) => b.length - a.length);

  let changed = true;
  while (changed && name) {
    changed = false;
    for (const suffix of suffixes) {
      if (name === suffix) {
        name = '';
        changed = true;
        break;
      }
      if (name.endsWith(' ' + suffix)) {
        name = name.slice(0, -(suffix.length + 1)).trimEnd();
        changed = true;
        break;
      }
    }
  }

  return name;
}

function buildPromotionNickname(member, config) {
  if (!member?.roles?.cache || typeof member.displayName !== 'string') {
    return { status: 'unavailable' };
  }

  const frontTitles = getHeldTitles(member, config, FRONT_TITLES);
  if (frontTitles.length > 1) {
    return { status: 'multiple_front_titles', titleCount: frontTitles.length };
  }

  const personalName = removePreviousTitles(member.displayName);
  if (!personalName) return { status: 'empty_name' };

  const lastTitles = getHeldTitles(member, config, LAST_TITLES);
  const parts = [];
  if (frontTitles.length === 1) parts.push(frontTitles[0].label);
  parts.push(personalName);
  parts.push(...lastTitles.map(item => item.label));

  const nickname = parts.join(' ');
  if (nickname.length > 32) {
    return { status: 'too_long', nickname, length: nickname.length };
  }

  return {
    status: nickname === member.displayName ? 'unchanged' : 'ready',
    nickname
  };
}

async function updatePromotionNickname(member, config) {
  const result = buildPromotionNickname(member, config);
  if (result.status !== 'ready') return result;

  try {
    await member.setNickname(result.nickname, 'Zarts: update rank titles after /promotion');
    return { status: 'updated', nickname: result.nickname };
  } catch (error) {
    return { status: 'failed', error };
  }
}

module.exports = {
  FRONT_TITLES,
  LAST_TITLES,
  removePreviousTitles,
  buildPromotionNickname,
  updatePromotionNickname
};
