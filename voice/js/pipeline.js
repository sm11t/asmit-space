/* The demo's engine: a port of the intent rules (backend/app/nlu.py) and the SQL
   builder (backend/app/sql_builder.py) from github.com/sm11t/myYogaTeacher, so a
   question runs in the browser with no server. Rules keep the repo's order and
   patterns. The spaCy fallback is not ported, and the rows are sample data. */
(function () {
  'use strict';

  // One entry per block of extract_intent, in the same order. `show` is the test as
  // the Python writes it, for the trace panel. `test` returns the match and params.
  const RULES = [
    {
      type: 'first_trial',
      show: 'r"(?:first|1st)\\s+trial\\s+session"',
      test(lo) {
        const m = /(?:first|1st)\s+trial\s+session/.exec(lo);
        if (!m) return null;
        const n = /(?:within|in)\s+(?:the\s+)?next\s+(\d+)\s*hours?/.exec(lo);
        if (n) return { m, params: { time: 'next_hours', hours: parseInt(n[1], 10) } };
        if (lo.includes('today')) return { m, params: { time: 'today' } };
        return { m, params: {} };
      }
    },
    {
      type: 'trial_expiring',
      show: 'r"(?:trial|trials)(?:\\s+period)?\\b.*?\\b(?:expir\\w*|ending)"',
      test(lo) {
        const m = /(?:trial|trials)(?:\s+period)?\b.*?\b(?:expir\w*|ending)/.exec(lo);
        if (!m) return null;
        const today = lo.includes('today');
        const tomorrow = lo.includes('tomorrow');
        const when = today && tomorrow ? 'today_tomorrow' : today ? 'today' : tomorrow ? 'tomorrow' : 'soon';
        return { m, params: { when } };
      }
    },
    {
      type: 'member_no_session',
      show: 'r"(?:member|membership|taken\\s+a\\s+membership).*(?:not\\s+booked.*?session|haven(?:\'|’)?t\\s+booked.*?session|no\\s+session).*past\\s+(\\d+)\\s*weeks?"',
      test(lo) {
        const m = /(?:member|membership|taken\s+a\s+membership).*(?:not\s+booked.*?session|haven(?:'|’)?t\s+booked.*?session|no\s+session).*past\s+(\d+)\s*weeks?/.exec(lo);
        return m ? { m, params: { weeks: parseInt(m[1], 10) } } : null;
      }
    },
    {
      type: 'never_booked',
      show: 'r"(?:never|not)\\s+booked.*session"',
      test(lo) {
        const m = /(?:never|not)\s+booked.*session/.exec(lo);
        return m ? { m, params: {} } : null;
      }
    },
    {
      type: 'trial_finished_no_membership',
      show: '"trial" in lo and r"finished|completed|at least" and "session" in lo and r"not\\s+taken|no\\s+membership|without\\s+membership"',
      test(lo) {
        if (!lo.includes('trial') || !/finished|completed|at least/.test(lo) || !lo.includes('session')) return null;
        const m = /not\s+taken|no\s+membership|without\s+membership/.exec(lo);
        return m ? { m, params: {} } : null;
      }
    },
    {
      type: 'membership_renew_today',
      show: 'r"membership.*renew.*today"',
      test(lo) {
        const m = /membership.*renew.*today/.exec(lo);
        return m ? { m, params: {} } : null;
      }
    },
    {
      type: 'count_members_period',
      show: 'lo.strip().startswith("how many") and "membership" in lo',
      test(lo) {
        if (!lo.trim().startsWith('how many') || !lo.includes('membership')) return null;
        const m = /how many/.exec(lo);
        if (lo.includes('this week')) return { m, params: { period: 'week' } };
        if (lo.includes('this month')) return { m, params: { period: 'month' } };
        return { m, params: {} };
      }
    },
    {
      type: 'list_students',
      show: 'r"\\b(my|mine|me|our)\\b" and "student" in lo',
      test(lo) {
        const m = /\b(my|mine|me|our)\b/.exec(lo);
        return m && lo.includes('student') ? { m, params: {} } : null;
      }
    }
  ];

  function parse(text) {
    const lo = text.toLowerCase();
    for (let i = 0; i < RULES.length; i++) {
      const hit = RULES[i].test(lo);
      if (hit) {
        return {
          rule: i + 1, show: RULES[i].show, type: RULES[i].type, params: hit.params,
          span: [hit.m.index, hit.m.index + hit.m[0].length]
        };
      }
    }
    return null;
  }

  /* ---------- SQL, one branch per query type ----------
     Same clauses as build_sql, with line breaks added for reading. `scope` is the
     teacher filter, added only when a teacher id is present. */
  const SCOPE = ':teacher_id';
  function scoped(col, p) { return p.teacher_id != null ? col + ' = ' + SCOPE : ''; }
  function where(list) {
    return 'WHERE ' + list.filter(Boolean).join('\n  AND ') + ';';
  }

  function build(type, p) {
    if (type === 'first_trial') {
      const w = ['se.is_trial = 1', 'se.is_first_session = TRUE'];
      if (p.time === 'today') w.push('DATE(se.start_time) = CURRENT_DATE');
      else if (p.time === 'next_hours') {
        // int() in the Python: only digits can reach the interval.
        w.push("se.start_time BETWEEN NOW() AND NOW() + INTERVAL '" + parseInt(p.hours || 0, 10) + " hours'");
      }
      w.push(scoped('se.teacher_id', p));
      return ['SELECT DISTINCT s.*', 'FROM student s', 'JOIN session se ON se.student_id = s.id', where(w)].join('\n');
    }
    if (type === 'trial_expiring') {
      const when = {
        today: 'DATE(s.trial_end_date) = CURRENT_DATE',
        tomorrow: "DATE(s.trial_end_date) = CURRENT_DATE + INTERVAL '1 day'",
        today_tomorrow: "DATE(s.trial_end_date) IN (CURRENT_DATE, CURRENT_DATE + INTERVAL '1 day')",
        soon: "s.trial_end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '3 day'"
      };
      return ['SELECT DISTINCT s.*', 'FROM student s', 'JOIN student_concierge sc ON sc.student_id = s.id',
        where([when[p.when] || when.soon, scoped('sc.teacher_id', p)])].join('\n');
    }
    if (type === 'never_booked') {
      return ['SELECT s.*', 'FROM student s', 'JOIN student_concierge sc ON sc.student_id = s.id',
        where(['NOT EXISTS (SELECT 1 FROM session se WHERE se.student_id = s.id)', scoped('sc.teacher_id', p)])].join('\n');
    }
    if (type === 'trial_finished_no_membership') {
      return ['SELECT DISTINCT s.*', 'FROM student s', 'JOIN session se ON se.student_id = s.id',
        'LEFT JOIN membership m ON m.student_id = s.id',
        where(['se.is_trial = 1', "se.status = 'FINISHED'", 'm.id IS NULL', scoped('se.teacher_id', p)])].join('\n');
    }
    if (type === 'member_no_session') {
      const weeks = parseInt(p.weeks || 4, 10);
      return ['SELECT DISTINCT s.*', 'FROM student s', 'JOIN membership m ON m.student_id = s.id',
        'JOIN student_concierge sc ON sc.student_id = s.id',
        where(['m.is_active = TRUE',
          'NOT EXISTS (\n    SELECT 1 FROM session se\n    WHERE se.student_id = s.id\n      AND se.start_time >= NOW() - INTERVAL \'' + weeks + ' weeks\')',
          scoped('sc.teacher_id', p)])].join('\n');
    }
    if (type === 'membership_renew_today') {
      return ['SELECT s.*', 'FROM student s', 'JOIN membership m ON m.student_id = s.id',
        'JOIN student_concierge sc ON sc.student_id = s.id',
        where(['m.next_renewal_date = CURRENT_DATE', scoped('sc.teacher_id', p)])].join('\n');
    }
    if (type === 'count_members_period') {
      const unit = p.period === 'week' || p.period === 'month' ? p.period : null;
      const clause = unit ? "DATE_TRUNC('" + unit + "', m.start_date) = DATE_TRUNC('" + unit + "', CURRENT_DATE)" : 'TRUE';
      return ['SELECT COUNT(*) AS cnt', 'FROM membership m', 'JOIN student s ON s.id = m.student_id',
        'JOIN student_concierge sc ON sc.student_id = s.id', where([clause, scoped('sc.teacher_id', p)])].join('\n');
    }
    if (type === 'list_students') {
      const tf = scoped('sc.teacher_id', p);
      return ['SELECT s.id, s.first_name, s.last_name', 'FROM student s',
        'JOIN student_concierge sc ON sc.student_id = s.id', (tf ? 'WHERE ' + tf + '\n' : '') + 'ORDER BY s.last_name;'].join('\n');
    }
    return '';
  }

  /* ---------- Sample rows ----------
     Made up for this page. Ids follow the dev seed, where teacher 1 has students
     1, 6, 11 and so on. Dates are relative to the visitor's today. */
  const PEOPLE = [
    [1, 'Maya', 'Iyer'], [6, 'Daniel', 'Ortiz'], [11, 'Priya', 'Raman'], [16, 'Sofia', 'Marin'],
    [21, 'Lena', 'Fischer'], [26, 'Omar', 'Haddad'], [31, 'Grace', 'Kim'], [36, 'Arjun', 'Mehta']
  ];
  function day(offset, h, m) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(h) + ':' + pad(m);
  }
  function person(i, extra) {
    const p = PEOPLE[i];
    return Object.assign({ id: p[0], first_name: p[1], last_name: p[2], email: p[1].toLowerCase() + '@example.com' }, extra);
  }

  function rows(type, p) {
    switch (type) {
      case 'first_trial': {
        const soon = p.time === 'next_hours';
        return [person(2, { trial_start_date: day(0, soon ? 9 : 8, 30) }), person(6, { trial_start_date: day(0, soon ? 10 : 7, 0) })];
      }
      case 'trial_expiring': {
        const off = p.when === 'today' ? 0 : 1;
        return [person(0, { trial_end_date: day(off, 9, 0) }), person(4, { trial_end_date: day(off, 18, 30) }), person(7, { trial_end_date: day(p.when === 'today_tomorrow' ? 0 : off, 21, 15) })];
      }
      case 'member_no_session':
        return [person(1, { credits: 12.5 }), person(3, { credits: 30 }), person(6, { credits: 5 })];
      case 'never_booked':
        return [person(5, { created_date: day(-9, 14, 2) }), person(2, { created_date: day(-4, 11, 40) }), person(7, { created_date: day(-2, 19, 25) }), person(4, { created_date: day(-1, 8, 10) })];
      case 'trial_finished_no_membership':
        return [person(4, { trial_end_date: day(2, 18, 30) }), person(7, { trial_end_date: day(5, 21, 15) })];
      case 'membership_renew_today':
        return [person(3, { credits: 30 }), person(1, { credits: 12.5 })];
      case 'count_members_period':
        return [{ cnt: p.period === 'week' ? 2 : p.period === 'month' ? 7 : 19 }];
      case 'list_students':
        return PEOPLE.map((x) => ({ id: x[0], first_name: x[1], last_name: x[2] }))
          .sort((a, b) => a.last_name.localeCompare(b.last_name));
      default:
        return [];
    }
  }

  // Questions a visitor can pick. The first is the example the app's own empty
  // state suggests. Whisper returns sentence case with punctuation.
  const QUESTIONS = [
    'Show me my students whose trial is expiring tomorrow.',
    'Who has their first trial session in the next 3 hours?',
    'Which members haven’t booked a session in the past 2 weeks?',
    'List my students who never booked a session.',
    'How many memberships started this month?'
  ];

  window.VOICE = { parse, build, rows, QUESTIONS, RULE_COUNT: RULES.length };
})();
