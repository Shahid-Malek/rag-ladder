export const site = {
  name: 'RAG-Ladder',
  repositoryPrivate: false,
  repository: 'https://github.com/Shahid-Malek/rag-ladder',
  repositoryApi: 'https://api.github.com/repos/Shahid-Malek/rag-ladder',
  contact: 'contact@shahidmalek.com',
  issues: 'https://github.com/Shahid-Malek/rag-ladder/issues',
  starCountFallback: null,
  localSetup: 'https://github.com/Shahid-Malek/rag-ladder#-run-it-locally',
  download: null,
} as const;

export const author = {
  name: 'Shahid Malek',
  linkedin: 'https://www.linkedin.com/in/shahidmalekai',
  github: 'https://github.com/Shahid-Malek',
  email: site.contact,
  // Held back until the PDF is approved; then: withBase('/Shahid_Malek_AIML.pdf').
  resume: null as string | null,
} as const;

export const missingData = {
  goldExcerpts: {
    value: null,
    label: 'Gold evidence excerpts are not included in the public export',
  },
} as const;
