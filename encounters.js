// Street encounters use the delivery clock. Only dispatch can pick up or deliver an order.
const roles = new Set(['courier', 'guard', 'clerk']);
const balance = 3;
const clashTimeout = 16;
const ok = { ok: true };
const refuse = reason => ({ ok: false, reason });
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const nearMissStories = {
  courier: {
    title: '两辆车差点擦上', line: '慢点！刚才车把都快碰上了，我箱子里的汤晃了一下。',
    talk: '道歉，一起看看餐箱', settled: '你停下来和对方确认箱里的东西没洒。他把盖子扣好，给你留出了车道。',
  },
  guard: {
    title: '门岗前的急刹', line: '看着点儿，刚才你车头擦着我过去的。这儿随时有人出门。',
    talk: '道歉，答应在门前减速', settled: '你把车停稳，确认对方没事。保安让出门边的位置，示意你慢慢走。',
  },
  clerk: {
    title: '窗口边的险情', line: '哎，差一点！我还端着东西呢，你的车离窗口太近了。',
    talk: '道歉，确认东西没洒', settled: '你看看店员手里的餐盘，两个人都松了口气。店员给你指了不挡窗口的停车处。',
  },
};

function matchingOrder(actor, order) {
  if (!order?.id) return null;
  if (actor.role === 'guard') {
    return order.status === 'delivering' && order.customerId === actor.locationId ? order : null;
  }
  if (actor.role === 'clerk') {
    return ['toRestaurant', 'waiting', 'ready'].includes(order.status) && order.restaurantId === actor.locationId ? order : null;
  }
  return null;
}

// Each vignette gives the player a concrete way to settle this particular dispute.
function story(actor, order, visit, ridingOrder) {
  if (actor.role === 'clerk' && order) {
    if (actor.locationId === 'r2') {
      return {
        title: '杯套上的小票', line: '刚才有人把两份饮料的杯套拿混了。你帮我跟单子上的品名再对一遍？',
        talk: '核对 · ' + (order.items?.[0]?.name || '饮品小票'),
        settled: '你们逐杯对上小票，店员把袋口贴上了你的取餐码。',
      };
    }
    if (actor.locationId === 'r3') {
      return {
        title: '取餐架上的纸袋', line: '我得把刚出炉那批分清楚。前一个人直接伸手就拿，你先告诉我尾号。',
        talk: '报取餐码 ' + order.pickupCode,
        settled: '店员在你的纸袋上写好尾号，把另一单移到了对面架子。',
      };
    }
    if (order.status === 'ready') {
      return {
        title: '两份同名的餐', line: '等等，这里有两袋一样的。上个班拿错过一次，咱俩得当面核对。',
        talk: '出示取餐码 ' + order.pickupCode,
        settled: '店员比对了小票，在你的纸袋上画了一个圈。回到取餐操作就能装箱。',
      };
    }
    return {
      title: '出餐口的叫号声', line: '别跟着喊单，窗口好几个声音，我听不清。你等的是哪一份？',
      talk: '报单 · ' + (order.items?.[0]?.name || '核对餐品'),
      settled: '你念出餐品，店员把对应的小票单独夹好。下次进门，他会认得你。',
    };
  }
  if (actor.role === 'guard' && order) {
    if (actor.locationId === 'c3') {
      return {
        title: '谁来前台签收', line: '这栋楼有两个前台。今天已经有一袋东西没人领，你得先确认找谁。',
        talk: '核对 · ' + (order.address || '前台地址'),
        settled: '你翻出订单上的楼栋和名字。保安指明了交接的前台。',
      };
    }
    return {
      title: '门岗前的送餐单', line: '先停一下。今天好几份餐送错了楼，这单是给哪位住户的？',
      talk: '核对收件人 · ' + (order.customerName || '查看配送单'),
      settled: '保安对上了住户信息，侧身让出交接的位置。现在可以去门前交付。',
    };
  }
  if (actor.role === 'courier' && ridingOrder?.status === 'delivering') {
    return {
      title: '两辆车争一条道', line: '我箱子里的汤都快晃出来了！这段路窄，你那单也赶时间？',
      talk: '约好先后再出发', settled: '你们错开出发。对方帮你看了一眼箱扣，留出了车头的位置。',
    };
  }
  const street = {
    courier: [
      {
        title: '借一步停车', line: '我刚把这块地方腾出来，转头你车就到跟前了。咱俩怎么停？',
        talk: '商量各留半个车位', settled: '你们把车头错开，空出一条取餐的路。对方朝你点点头。',
      },
      {
        title: '掉在地上的封签', line: '我刚贴好的封签怎么掉地上了？你看见是谁蹭到车没？',
        talk: '一起查看餐箱', settled: '你们发现箱盖的搭扣夹住了封签。他换了一张，拍拍你的车座道谢。',
      },
    ],
    guard: [
      {
        title: '门口的黄线', line: '这条线得给进出的住户留着。车停在这儿，人就只能绕了。',
        talk: '约好在线外交接', settled: '你答应把通道留出来。保安指了指门边能停车的位置。',
      },
      {
        title: '被挪走的配送架', line: '雨棚下的配送架换位置了。刚才有人硬往旧门口送，我得再说一遍。',
        talk: '问清新交接点', settled: '保安把换位置的缘由讲明白，招呼你以后有单先到门口碰头。',
      },
    ],
    clerk: [
      {
        title: '窗口要留给取餐的人', line: '师傅，这里得让取好号的人先过。你是来等餐，还是找人？',
        talk: '问清排队位置', settled: '你们把等餐和交接的位置说清了。店员记住了你的头盔。',
      },
      {
        title: '少了一只保温袋', line: '刚才一拨人走完，柜台少了一只保温袋。你出门时看见了吗？',
        talk: '帮忙看看柜台边', settled: '袋子挂在柜台侧面。店员把它取下来，给你让出了靠窗的位置。',
      },
    ],
  };
  return street[actor.role][visit % street[actor.role].length];
}

const cues = {
  pressure: '对方向前挤来', opening: '对方松了劲',
};
const clashChoices = [
  { id: 'push', label: '推开对方' }, { id: 'brace', label: '稳住脚步' }, { id: 'leave', label: '脱离争执' },
];
const clashPatterns = {
  courier: ['pressure', 'opening', 'opening', 'pressure', 'opening'],
  guard: ['pressure', 'pressure', 'opening', 'pressure', 'opening'],
  clerk: ['opening', 'pressure', 'opening', 'opening', 'pressure'],
};

function relationship(score) {
  if (score >= 2) return '信得过你';
  if (score === 1) return '有些交情';
  if (score === -1) return '心有芥蒂';
  if (score <= -2) return '对你戒备';
  return '点头之交';
}

export function createEncounters() {
  const state = { now: 0, active: null, reputation: 0, history: [] };
  const contacts = new Map();
  const orderPasses = new Map();
  const timeAt = now => Number.isFinite(now) ? Math.max(now, state.now) : state.now;
  const relation = actorId => contacts.get(actorId)?.score || 0;
  let incident;

  function reset(now = 0) {
    contacts.clear();
    orderPasses.clear();
    incident = null;
    state.active = null;
    state.reputation = 0;
    state.history.length = 0;
    state.now = Math.max(0, Number.isFinite(now) ? now : 0);
  }

  function available(actor, now, { order, automatic = false, incident: trigger } = {}) {
    if (state.active || !actor?.id || !roles.has(actor.role)) return false;
    const contact = contacts.get(actor.id);
    if (contact && timeAt(now) < contact.readyAt) return false;
    if (trigger === 'nearMiss') return true;
    const target = matchingOrder(actor, order);
    if (target && orderPasses.get(actor.id)?.has(target.id)) return false;
    // Familiar staff wave the player through on deliveries. Voluntary conversations remain available.
    if (automatic && (!target || (contact?.score ?? 0) >= 2)) return false;
    return true;
  }

  function start(actor, now, context = {}) {
    if (!available(actor, now, context)) return refuse('现在没有新的街头事件。');
    state.now = timeAt(now);
    const contact = contacts.get(actor.id) || { score: 0, visits: 0, readyAt: 0 };
    const nearMiss = context.incident === 'nearMiss';
    const order = nearMiss ? null : matchingOrder(actor, context.order);
    const scene = nearMiss ? nearMissStories[actor.role] : story(actor, order, contact.visits, context.order);
    let greeting = '';
    if (contact.score < 0) greeting = '上回的事我还记着。';
    else if (contact.score > 0) greeting = '老熟人了，跟你说一声。';
    else if (!contact.visits && state.reputation <= -2) greeting = '附近都在说刚才那场争执。';
    incident = { scene, visit: contact.visits, requiresCheck: Boolean(order && contact.score < 0), expiresAt: 0 };
    state.active = {
      actorId: actor.id, role: actor.role, name: actor.name, placeName: actor.placeName || '',
      orderId: order?.id || null, relation: contact.score, relationship: relationship(contact.score),
      title: scene.title, line: greeting + scene.line, phase: 'dialogue',
      choices: [{ id: 'talk', label: scene.talk }, { id: 'clash', label: '上前推搡' }, { id: 'leave', label: '转身离开' }],
      round: 0, playerBalance: balance, npcBalance: balance, cue: '', lastAction: '',
    };
    return ok;
  }

  function finish(kind, title, text, change) {
    const a = state.active;
    const score = clamp(a.relation + change, -3, 3);
    const before = state.reputation;
    state.reputation = clamp(before + score - a.relation, -12, 12);
    const delay = kind === 'leave' ? 30 : kind === 'peace' ? 65 : 100;
    contacts.set(a.actorId, { score, visits: incident.visit + 1, readyAt: state.now + delay });
    if (a.orderId) {
      const passed = orderPasses.get(a.actorId) || new Set();
      passed.add(a.orderId);
      orderPasses.set(a.actorId, passed);
    }
    const outcome = {
      actorId: a.actorId, role: a.role, name: a.name, title, text, kind, time: state.now,
      orderId: a.orderId, reputationDelta: state.reputation - before,
      relation: score, relationship: relationship(score), lastAction: a.lastAction,
    };
    state.history.unshift(outcome);
    if (state.history.length > 30) state.history.pop();
    state.active = null;
    incident = null;
    return { ok: true, outcome };
  }

  function nextCue() {
    const a = state.active;
    const pattern = clashPatterns[a.role];
    return pattern[(incident.visit + a.round - 1) % pattern.length];
  }

  function tick(now) {
    state.now = timeAt(now);
    if (state.active?.phase === 'clash' && state.now >= incident.expiresAt) {
      return finish('clash', '人群把你们隔开', '路过的人走到你们中间。对方退回原处，这场争执仍会被街坊记住。', -1);
    }
    return ok;
  }

  function choose(action, now) {
    const expired = tick(now);
    if (expired.outcome) return expired;
    const a = state.active;
    if (!a || !a.choices.some(choice => choice.id === action)) return refuse('这个动作现在不可用。');
    if (action === 'leave') {
      if (a.phase === 'clash') return finish('clash', '你先退开了', '你主动拉开距离。对方没有追过来，但记下了这场争执。', -1);
      return finish('leave', '各走各的路', '你给对方让出位置。街上的事暂时告一段落。', 0);
    }
    if (action === 'talk' && incident.requiresCheck) {
      incident.requiresCheck = false;
      state.active = {
        ...a, line: '上回咱俩闹得不太愉快。我再看一眼原订单，确认清楚就让你走。',
        choices: [{ id: 'confirm', label: '让对方核实订单' }, ...a.choices.slice(1)],
      };
      return ok;
    }
    if (action === 'talk' || action === 'confirm') return finish('peace', '事情说开了', incident.scene.settled, 1);
    if (action === 'clash') {
      state.active = { ...a, phase: 'clash', round: 1, choices: clashChoices, line: '两人撞到一起。看清对方的动静，保持自己的平衡。' };
    } else {
      // A shove during an opening or holding steady under pressure wins the exchange.
      const correct = action === (nextCue() === 'pressure' ? 'brace' : 'push');
      state.active = {
        ...a, lastAction: action, round: a.round + 1,
        playerBalance: a.playerBalance - (correct ? 0 : 1), npcBalance: a.npcBalance - (correct ? 1 : 0),
        line: correct ? '对方退了一步，旁边已经有人回头看。' : '你退了一步，身后传来一阵车铃声。',
      };
      if (state.active.playerBalance === 0) return finish('clash', '你被人群挤退', '你踉跄着退开，路过的人把车扶正。对方不想再和你打交道。', -2);
      if (state.active.npcBalance === 0) return finish('clash', '对方退开了', '对方松开了手。几名路人目睹了争执，事情传到了街坊耳朵里。', -2);
    }
    incident.expiresAt = state.now + clashTimeout;
    state.active.cue = cues[nextCue()];
    return ok;
  }

  // Real-time street incidents share the same shift reputation and contacts
  // as dialogue choices, but cannot sign off an order or close a conversation.
  function recordIncident({id,name,kind,time}) {
    if(state.active || !id)return null;
    const previous=state.reputation;
    state.now=timeAt(time);
    const assault=kind==='fight';
    const contact=contacts.get(id)??{score:0,visits:0,readyAt:0};
    const score=clamp(contact.score-(assault?1:2),-3,3);
    contacts.set(id,{score,visits:contact.visits+1,readyAt:Math.max(contact.readyAt,state.now+10)});
    state.reputation=clamp(previous-(assault?1:2),-12,12);
    const outcome={kind,time:state.now,actorId:id,name:name||'街坊',orderId:null,
      title:assault?'街头冲突':'抢车纠纷',
      text:assault?'刚才的冲突传开了，附近的人对你有了戒心。':'街坊看见你抢走了别人的车。',
      reputationDelta:state.reputation-previous,relation:score,relationship:relationship(score)};
    state.history.unshift(outcome);
    if(state.history.length>30)state.history.pop();
    return outcome;
  }
  return { state, reset, available, start, choose, tick, relation,recordIncident };
}
