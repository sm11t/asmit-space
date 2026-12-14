/* asmit.space: one list of everything on the site.
   The home page index and the desktop's folders are both drawn from this file,
   so an entry is added, renamed or removed in exactly one place.

   Every line of copy here comes from the resume fact base (wewillbethere/profile/profile.yaml).
   Do not add a number, a tool or a claim that is not recorded there.

   kind:  'showcase'  a full page of its own, opened at `href`
          'card'      no page; the facts below are shown in place
          'external'  a link that leaves the site
   Only real, working `href`s belong here. */
window.PORTFOLIO = {
  person: {
    name: 'Asmit Datta',
    location: 'New York, NY',
    line: 'M.S. Computer Science at New York University, expected May 2028. B.S. Computer Science from Arizona State University, May 2026.',
    links: [
      { label: 'LinkedIn', href: 'https://linkedin.com/in/asmitrajeet' },
      { label: 'GitHub', href: 'https://github.com/sm11t' },
      { label: 'Resume', href: '/resume/' }
    ]
  },

  work: [
    {
      id: 'bizzi',
      org: 'Bizzi',
      role: 'Co-Founder',
      dates: '',
      location: 'New York, NY',
      status: 'Pre-launch',
      summary: 'A real-time New York nightlife app that shows people where the night is happening and which bars have live deals.',
      items: [
        {
          id: 'bizzi-demo', kind: 'showcase', title: 'Try the app', href: '/bizzi/', maximize: true, icon: 'bizzi',
          blurb: 'The app itself, running in the browser, beside the agents that search, plan and keep its data current.',
          tech: ['Expo', 'React Native', 'TypeScript', 'MapLibre', 'Supabase']
        },
        {
          id: 'bizzi-card', kind: 'card', title: 'About Bizzi',
          points: [
            'Building the consumer app and its backend on Supabase.',
            'A multi-agent pipeline on LangGraph and the Claude API, through the Vercel AI SDK, keeps the venue data current: a scout agent on the Google Places API, a deals agent reading venue websites and Instagram, and a verifier agent that checks each result against Pinecone vector search before it is stored.',
            'A public preview at bizzi.nyc has drawn about 100 early-access signups.'
          ],
          tech: ['Supabase', 'LangGraph', 'Claude API', 'Vercel AI SDK', 'Google Places API', 'Pinecone'],
          link: { label: 'bizzi.nyc', href: 'https://bizzi.nyc' }
        }
      ]
    },
    {
      id: 'watchdna',
      org: 'WatchDNA',
      role: 'Lead Engineer (Capstone)',
      dates: 'Aug 2025 – Jul 2026',
      location: 'Ontario, Canada (Remote)',
      summary: 'The store locator on watchdna.com, the backend under it, and the iOS and Android app, for the directory of watch brands and their authorized dealers.',
      items: [
        {
          id: 'watchdna-showcase', kind: 'showcase', title: 'WatchDNA', href: '/watchdna/', maximize: true,
          blurb: 'The store locator, the admin console and the app, recreated so you can try them.',
          tech: ['Node.js', 'PostgreSQL', 'Mapbox', 'Python', 'React Native', 'Expo', 'Supabase']
        }
      ]
    },
    {
      id: 'myyogateacher',
      org: 'MyYogaTeacher',
      role: 'Software Engineer Intern',
      dates: 'May 2025 – Jan 2026',
      location: 'San Diego, CA (Remote)',
      summary: 'A smartwatch health feature taken from the first PRD to Swift and UIKit, and a voice-to-SQL pipeline for the admin team.',
      items: [
        {
          id: 'myt-health', kind: 'showcase', title: 'Health Metrics', href: '/myt/', maximize: true,
          blurb: 'From the first PRD to native Swift and UIKit: the app, its architecture and haptic touch on the graphs.',
          tech: ['Swift', 'UIKit', 'HealthKit', 'Core Data']
        },
        {
          id: 'myt-voice', kind: 'showcase', title: 'Voice to SQL', href: '/voice/', maximize: true,
          blurb: 'A spoken question becomes a database report, replacing the admin team’s Ctrl+F-and-edit workflow.',
          tech: ['Whisper', 'Python', 'FastAPI', 'Go', 'PostgreSQL', 'React']
        }
      ]
    },
    {
      id: 'aisociety',
      org: 'The AI Society at ASU',
      role: 'Technical Officer',
      dates: 'Aug 2025 – Jan 2026',
      location: 'Tempe, AZ',
      summary: 'Workshops and study sessions that made machine learning approachable to students with no technical background.',
      items: [
        {
          id: 'aisociety-card', kind: 'card', title: 'The AI Society at ASU',
          points: [
            'Ran workshops and study sessions on machine learning for students of all majors, and wrote the materials for them.',
            'Mentored four freshmen through their first ML project, an emotion detection system reading facial expressions and audio cues.'
          ],
          tech: ['Teaching', 'Mentoring', 'Machine learning']
        }
      ]
    },
    {
      id: 'delhi',
      org: 'University of Delhi',
      role: 'Research Study Assistant',
      dates: 'May 2024 – Aug 2024',
      location: 'New Delhi, India',
      summary: 'Machine learning research under Prof. R. P. Singh.',
      items: [
        {
          id: 'delhi-card', kind: 'card', title: 'University of Delhi',
          points: [
            'Optimized Gaussian Process classifiers for high-dimensional data, under Prof. R. P. Singh.'
          ],
          tech: ['Gaussian Processes', 'Machine learning']
        }
      ]
    },
    {
      id: 'flickmatch',
      org: 'Flickmatch',
      role: 'Software Engineer Intern',
      dates: 'May 2023 – Aug 2023',
      location: 'New Delhi, India',
      summary: 'My first internship. I revamped their whole website.',
      items: [
        {
          id: 'flickmatch-card', kind: 'card', title: 'Flickmatch',
          points: [
            'Revamped the website end to end, turning the new Figma designs into responsive React and Material-UI components across every page.',
            'Wrote the state management as modular pieces rather than per page, so the same logic carried across the site as it grew.'
          ],
          tech: ['React', 'Material-UI', 'Figma'],
          link: { label: 'flickmatch.in', href: 'https://flickmatch.in' }
        }
      ]
    }
  ],

  projects: [
    {
      id: 'helix', title: 'Helix', dates: 'Nov 2026',
      summary: 'A B2B commercial real estate tool, built with two teammates in 36 hours at HackPrinceton on CoStar\u2019s data. It screens 26 business types against a listed space through building, affordability and compliance gates and returns a cited investment memorandum.',
      tech: ['Python', 'LangChain', 'OpenRouter', 'Census ACS', 'Matterport', 'Vexcel'],
      items: [
        { id: 'helix-page', kind: 'showcase', title: 'Helix', href: '/helix/', maximize: true }
      ]
    },
    {
      id: 'sunroom', title: 'Sunroom', dates: 'Jun 2026',
      summary: 'An agent-native New York rental marketplace, built solo as a working demo. A renter agent and a landlord agent negotiate within limits each side signs, and nothing binds until a person approves it.',
      tech: ['Next.js', 'TypeScript', 'Postgres', 'pgvector', 'Vercel AI SDK', 'Claude', 'Langfuse'],
      items: [
        { id: 'sunroom-memo', kind: 'showcase', title: 'The memo', href: '/sunroom/', maximize: true },
        { id: 'sunroom-tech', kind: 'showcase', title: 'Technical deep-dive', href: '/sunroom-tech/', maximize: true }
      ]
    },
    {
      id: 'torii', title: 'Torii', dates: 'Mar 2026',
      summary: 'Know Your Agent. An MCP proxy between AI agents and the paid tools they call, enforcing identity, policy and budget on every request. Built in a day, on two production dependencies.',
      tech: ['TypeScript', 'Bun', 'Hono', 'SQLite', 'MCP', 'x402'],
      items: [
        { id: 'torii-page', kind: 'showcase', title: 'Torii', href: '/kya/', maximize: true },
        { id: 'torii-repo', kind: 'external', title: 'Source on GitHub', href: 'https://github.com/sm11t/KYA' }
      ]
    },
    {
      id: 'lead-engine', title: 'Lead Engine', dates: '2026',
      summary: 'Tracked Arizona real estate prices from five sources, then wired the rest into a multi-agent system that scouts, scores and calls. 2,129 leads sourced.',
      tech: ['Python', 'LangGraph', 'LangChain', 'FastAPI', 'React'],
      items: [
        { id: 'lead-engine-page', kind: 'showcase', title: 'Lead Engine', href: '/lead-engine/', maximize: true }
      ]
    },
    {
      id: 'pash', title: 'Pash', dates: '2026',
      summary: 'Splits a song into vocals, drums, bass and instrumentals with Demucs v4. Uploads land in S3, jobs queue through SQS, and separation runs on a remote CUDA worker, 5-10x faster than on CPU.',
      tech: ['Demucs v4', 'AWS S3', 'SQS', 'CUDA', 'FastAPI', 'React'],
      items: [
        { id: 'pash-story', kind: 'showcase', title: 'How it works', href: '/stems/', maximize: true },
        { id: 'pash-app', kind: 'showcase', title: 'Open the app', href: '/pash/', maximize: true }
      ]
    },
    {
      id: 'sentinalai', title: 'SentinalAI', dates: '2025',
      summary: 'An AI-powered CCTV camera that reads LiDAR proximity sensors to map the objects in its view, detects them with YOLOv8, and shows readings and detections live.',
      tech: ['Python', 'YOLOv8', 'LiDAR'],
      items: [
        { id: 'sentinalai-page', kind: 'showcase', title: 'SentinalAI', href: '/lab/sentinalai/' }
      ]
    },
    {
      id: 'lynti', title: 'Lynti', dates: '2024',
      summary: 'Driver and rider apps that digitize ride booking and sharing in Shillong, India, where Uber and other large ride-hailing companies are not allowed.',
      tech: ['React Native', 'Expo', 'TypeScript', 'Node.js', 'WebSockets'],
      items: [
        { id: 'lynti-page', kind: 'showcase', title: 'Lynti', href: '/lab/lynti/' }
      ]
    },
    {
      id: 'neuropilot', title: 'NeuroPilot', dates: '2025',
      summary: 'An Electron browser shell with Work and Relax modes, where gpt-3.5-turbo summarizes the open page and says when to take a break.',
      tech: ['Electron', 'JavaScript', 'OpenAI API'],
      items: [
        { id: 'neuropilot-page', kind: 'showcase', title: 'NeuroPilot', href: '/lab/neuropilot/' }
      ]
    },
    {
      id: 'jobify', title: 'JobifyASU', dates: '2024',
      summary: 'A Python desktop tool that walked ASU\u2019s student job board, drafted a cover letter for each listing, and applied only when I pressed Apply.',
      tech: ['Python', 'Selenium', 'CustomTkinter', 'OpenAI API'],
      items: [
        { id: 'jobify-page', kind: 'showcase', title: 'JobifyASU', href: '/lab/jobify/' }
      ]
    },
    {
      id: 'portfolio', title: 'asmit.space', dates: '',
      summary: 'My own room, modeled in Blender and put in the browser. You walk up to the desk, click the machine, and every project opens as its own artifact instead of a list of links.',
      tech: ['Blender', 'Three.js', 'JavaScript'],
      items: [
        { id: 'portfolio-room', kind: 'showcase', title: 'The room', href: '/views/theroom.html' },
        { id: 'portfolio-repo', kind: 'external', title: 'Source on GitHub', href: 'https://github.com/sm11t/asmit-space' }
      ]
    }
  ],

  writing: [
    {
      id: 'brain', title: 'Brain',
      summary: 'A personal second brain that runs on markdown files, wikilinks and a Claude Code loop.',
      items: [{ id: 'brain-page', kind: 'showcase', title: 'Brain', href: '/brain/', maximize: true }]
    },
    {
      id: 'airpods', title: 'AirPods that read your brain',
      summary: 'An engineering read of Apple’s patent for an earbud tip lined with brain sensors.',
      items: [{ id: 'airpods-page', kind: 'showcase', title: 'AirPods that read your brain', href: '/airpods/', maximize: true }]
    }
  ],

  resume: { id: 'resume', kind: 'showcase', title: 'Resume', href: '/resume/' },

  // The Featured list on the desktop, in this order. `id` is an item id from above;
  // `year` is the year the work was made.
  featured: [
    { id: 'helix-page', title: 'Helix', year: '2026' },
    { id: 'myt-health', title: 'Health Metrics', sub: 'MyYogaTeacher', year: '2025' },
    { id: 'torii-page', title: 'Torii', year: '2026' },
    { id: 'pash-story', title: 'Pash', year: '2026' },
    { id: 'sunroom-memo', title: 'Sunroom', year: '2026' }
  ],

  // Small things that live on the desktop but are not portfolio entries.
  extras: [
    { id: 'bizzi-app', kind: 'showcase', title: 'Bizzi', href: '/bizzi/', maximize: true, icon: 'bizzi', note: 'The Bizzi app and its agents.' },
    { id: 'space', kind: 'showcase', title: 'Space', href: '/space/index.html', note: 'A walkable 3D space, in progress.' }
  ]
};
