/**
 * Document taxonomy and starter templates.
 *
 * This is the Phase 1 seed of the `document_types`, `templates` and
 * `template_sections` entities. It is plain data so it can later be loaded
 * into the database unchanged.
 *
 * PROVENANCE: every template here is a starter structure written from widely
 * used conventions for each document type. None of them is an official
 * institutional template, and none was derived from analysed examples yet
 * (that is Phase 3). The UI shows this provenance wherever a template appears.
 */

export const FAMILIES = [
  { id: 'academic', name: 'Academic & educational' },
  { id: 'scientific', name: 'Scientific & research' },
  { id: 'technical', name: 'Technical & engineering' },
  { id: 'essays', name: 'Essays & intellectual writing' },
  { id: 'correspondence', name: 'Letters & correspondence' },
  { id: 'applications', name: 'Applications & admissions' },
  { id: 'proposals', name: 'Proposals & strategic plans' },
  { id: 'reports', name: 'Reports & assessments' },
  { id: 'administrative', name: 'Administrative & organizational' },
  { id: 'legal', name: 'Legal & contractual' },
  { id: 'financial', name: 'Financial' },
  { id: 'personal-admin', name: 'Personal & life administration' },
  { id: 'creative', name: 'Creative & literary' },
  { id: 'communication', name: 'Communication & PR' },
  { id: 'presentations', name: 'Presentations & visual communication' },
  { id: 'instructional', name: 'Instructional & reference' },
  { id: 'software', name: 'Software & digital documentation' },
  { id: 'analytical', name: 'Analytical & decision-making' },
  { id: 'records', name: 'Records, logs & registers' },
  { id: 'development', name: 'Personal development & reflection' },
];

const STARTER_PROVENANCE = Object.freeze({
  version: '1.0.0',
  createdAt: '2026-12-16',
  lastReviewedAt: '2026-12-16',
  kind: 'generic',
  sources: [],
  evidence:
    'Starter structure written from general conventions for this document type. ' +
    'Not derived from analysed examples and not an official institutional template. ' +
    'Explicit submission instructions always take precedence.',
});

/** Section helper keeps the data below compact. */
const s = (key, title, required, guidance, questions = []) => ({ key, title, required, guidance, questions });

export const DOCUMENT_TYPES = [
  {
    id: 'research-proposal',
    name: 'Research proposal',
    familyId: 'academic',
    description: 'Argues that a research question is worth answering and that your plan can answer it.',
    purpose: 'Secure approval, supervision or funding for a planned piece of research.',
    audience: 'Supervisors, review committees, funding bodies.',
    useCases: ['Graduate admissions', 'Thesis approval', 'Research funding', 'Fellowships'],
    keywords: {
      phrases: ['research proposal', 'grant proposal', 'funding proposal', 'thesis proposal', 'dissertation proposal'],
      strong: ['fund', 'funding', 'foundation', 'grant', 'propose', 'proposal', 'hypothesis', 'research'],
      weak: ['convince', 'study', 'investigate', 'methodology', 'experiment', 'phd'],
    },
    template: {
      id: 'research-proposal.standard',
      variant: 'Traditional academic',
      sections: [
        s('title-abstract', 'Summary', true, 'In 150–250 words: the problem, your question, the approach, and why it matters.', ['What single question will this research answer?']),
        s('background', 'Background and rationale', true, 'Establish what is known, what is not, and why the gap matters.', ['What is the current state of knowledge?', 'What gap or problem motivates this work?']),
        s('questions', 'Research questions and objectives', true, 'State specific, answerable questions or testable hypotheses.', ['What exactly will you test or answer?']),
        s('literature', 'Literature review', false, 'Position the work against the most relevant prior studies. Cite real sources only.'),
        s('methods', 'Methodology', true, 'Describe design, materials, participants or data, procedures and analysis in enough detail to judge feasibility.', ['What data will you collect and how?', 'How will you analyse it?']),
        s('timeline', 'Timeline', true, 'Break the work into phases with realistic durations.'),
        s('resources', 'Budget and resources', false, 'List equipment, personnel and costs if funding is requested.'),
        s('ethics', 'Ethical considerations', false, 'Address consent, data protection, risk and required approvals.'),
        s('outcomes', 'Expected outcomes and significance', true, 'Explain what will be different if the research succeeds, and for whom.'),
        s('limitations', 'Limitations and risks', false, 'Name the main risks and how you will mitigate them.'),
        s('references', 'References', true, 'Full citations for every source mentioned.'),
      ],
      formatting: ['Numbered or clearly titled sections', 'Consistent citation style (often APA or the funder’s style)', 'Respect stated word or page limits'],
    },
    commonMistakes: ['Questions too broad to answer in the time available', 'Methods described vaguely', 'Significance asserted rather than argued', 'Ignoring the funder’s or institution’s explicit requirements'],
    qualityCriteria: ['Clear, answerable research question', 'Methods matched to the question', 'Feasible timeline and resources', 'Significance explained for the intended reader'],
  },
  {
    id: 'research-paper',
    name: 'Research paper',
    familyId: 'academic',
    description: 'Reports original research: what was asked, how it was studied, what was found and what it means.',
    purpose: 'Communicate findings to a scholarly audience, usually for publication or assessment.',
    audience: 'Researchers, reviewers, journal editors, instructors.',
    useCases: ['Journal submission', 'Conference paper', 'Course research project'],
    keywords: {
      phrases: ['research paper', 'journal article', 'scientific paper', 'imrad'],
      strong: ['paper', 'manuscript', 'journal', 'publish', 'publication', 'findings'],
      weak: ['results', 'study', 'data', 'experiment', 'research', 'conference'],
    },
    template: {
      id: 'research-paper.imrad',
      variant: 'IMRaD',
      sections: [
        s('abstract', 'Abstract', true, 'Summarise purpose, methods, key results and conclusion, usually in under 250 words.'),
        s('introduction', 'Introduction', true, 'Move from the broad context to the specific gap, then state your aim or hypothesis.'),
        s('methods', 'Methods', true, 'Give enough detail for someone else to reproduce the work.'),
        s('results', 'Results', true, 'Report what you found, without interpretation. Point to tables and figures.'),
        s('discussion', 'Discussion', true, 'Interpret the results, compare with prior work, and state limitations.'),
        s('conclusion', 'Conclusion', false, 'State the main takeaway and what should happen next.'),
        s('acknowledgements', 'Acknowledgements', false, 'Funding sources and contributors.'),
        s('references', 'References', true, 'Every cited source, in the journal’s required style.'),
      ],
      formatting: ['Journal author guidelines override this template', 'Numbered tables and figures with captions', 'Consistent citation style'],
    },
    commonMistakes: ['Interpreting results inside the Results section', 'Overstating conclusions', 'Missing limitations', 'Methods not reproducible'],
    qualityCriteria: ['Clear contribution', 'Reproducible methods', 'Conclusions supported by results', 'Honest limitations'],
  },
  {
    id: 'literature-review',
    name: 'Literature review',
    familyId: 'academic',
    description: 'Synthesises existing research on a topic to show what is known, contested and missing.',
    purpose: 'Map a field and justify further work, either standalone or as a chapter.',
    audience: 'Researchers, supervisors, examiners.',
    useCases: ['Thesis chapter', 'Standalone review article', 'Background for a proposal'],
    keywords: {
      phrases: ['literature review', 'review the literature', 'review of the literature', 'systematic review', 'state of the art'],
      strong: ['literature', 'review', 'synthesis', 'synthesize', 'synthesise', 'survey'],
      weak: ['sources', 'studies', 'existing research', 'field', 'papers'],
    },
    template: {
      id: 'literature-review.thematic',
      variant: 'Thematic',
      sections: [
        s('introduction', 'Introduction', true, 'Define the topic, scope and why a review is needed now.'),
        s('method', 'Search and selection approach', false, 'Where and how you searched, and what you included or excluded.'),
        s('themes', 'Thematic synthesis', true, 'Organise by theme or debate, not source by source. Compare and contrast findings.', ['What are the main themes or schools of thought?']),
        s('gaps', 'Gaps and open questions', true, 'What remains unknown, inconsistent or under-studied?'),
        s('conclusion', 'Conclusion', true, 'Summarise the state of the field and its implications for future work.'),
        s('references', 'References', true, 'Every source discussed.'),
      ],
      formatting: ['Headings for each theme', 'Consistent citation style'],
    },
    commonMistakes: ['Summarising one source after another instead of synthesising', 'No clear scope', 'No critical evaluation of sources'],
    qualityCriteria: ['Synthesis across sources', 'Critical evaluation', 'Clearly identified gaps'],
  },
  {
    id: 'technical-report',
    name: 'Technical report',
    familyId: 'technical',
    description: 'Documents a technical investigation, test, design or evaluation and its results.',
    purpose: 'Give engineers and decision-makers an accurate record of technical work and its implications.',
    audience: 'Engineers, technical managers, clients.',
    useCases: ['Test reports', 'Design evaluations', 'Incident analysis', 'Feasibility studies'],
    keywords: {
      phrases: ['technical report', 'test report', 'engineering report', 'feasibility study'],
      strong: ['technical', 'engineering', 'testing', 'tested', 'specification', 'performance', 'system', 'prototype'],
      weak: ['results', 'evaluation', 'design', 'server', 'hardware', 'software', 'report'],
    },
    template: {
      id: 'technical-report.standard',
      variant: 'Standard',
      sections: [
        s('summary', 'Summary', true, 'Key findings and recommendations in a few sentences for readers who stop here.'),
        s('introduction', 'Introduction and scope', true, 'What was investigated, why, and what is out of scope.'),
        s('background', 'Background', false, 'Context the reader needs: system description, prior work, constraints.'),
        s('method', 'Method', true, 'Equipment, configuration, procedures and conditions.'),
        s('results', 'Results', true, 'Measured outcomes, with tables and figures.'),
        s('discussion', 'Discussion', true, 'What the results mean, sources of error, and limitations.'),
        s('recommendations', 'Recommendations', true, 'Concrete, prioritised actions.'),
        s('appendices', 'Appendices', false, 'Raw data, configurations, extended calculations.'),
      ],
      formatting: ['Numbered sections', 'Units on every quantity', 'Labelled tables and figures'],
    },
    commonMistakes: ['Burying the conclusion', 'Missing test conditions', 'Recommendations not tied to results'],
    qualityCriteria: ['Reproducible method', 'Accurate data', 'Actionable recommendations'],
  },
  {
    id: 'formal-letter',
    name: 'Formal letter',
    familyId: 'correspondence',
    description: 'A structured letter to an organisation or person in an official or professional capacity.',
    purpose: 'Make a request, complaint, notification or inquiry on the record.',
    audience: 'Organisations, officials, landlords, institutions.',
    useCases: ['Complaints', 'Requests', 'Notices', 'Inquiries', 'Appeals'],
    keywords: {
      phrases: ['formal letter', 'letter of complaint', 'complaint letter', 'letter of inquiry', 'letter of appeal'],
      strong: ['letter', 'complaint', 'landlord', 'appeal', 'inquiry', 'request', 'notify', 'formally'],
      weak: ['write to', 'council', 'company', 'office', 'department', 'customer service'],
    },
    template: {
      id: 'formal-letter.block',
      variant: 'Block format',
      sections: [
        s('sender', 'Sender details', true, 'Your name, address and contact details, then the date.'),
        s('recipient', 'Recipient details', true, 'Recipient name, title, organisation and address.'),
        s('subject', 'Subject line', false, 'A short line stating what the letter is about, including any reference number.'),
        s('salutation', 'Salutation', true, '“Dear Ms Rivera,” or “Dear Sir or Madam,” if the name is unknown.'),
        s('purpose', 'Opening: purpose', true, 'State why you are writing in the first one or two sentences.'),
        s('details', 'Details', true, 'Relevant facts, dates and evidence, in order.'),
        s('action', 'Requested action', true, 'Say exactly what you want to happen and by when.'),
        s('closing', 'Closing and signature', true, '“Yours sincerely,” (named recipient) or “Yours faithfully,” then your name.'),
      ],
      formatting: ['Block format, left-aligned', 'One page where possible', 'Single spacing with a blank line between paragraphs'],
    },
    commonMistakes: ['Purpose not stated early', 'Emotional tone', 'No clear requested action or deadline'],
    qualityCriteria: ['Purpose clear in the opening', 'Appropriate tone', 'Concise', 'Specific requested action'],
  },
  {
    id: 'cover-letter',
    name: 'Cover letter',
    familyId: 'correspondence',
    description: 'A one-page letter that accompanies a job application and argues you are a strong fit.',
    purpose: 'Persuade a hiring manager to interview you.',
    audience: 'Hiring managers and recruiters.',
    useCases: ['Job applications', 'Internship applications', 'Speculative applications'],
    keywords: {
      phrases: ['cover letter', 'covering letter', 'application letter', 'letter of interest'],
      strong: ['job', 'position', 'role', 'hiring', 'apply', 'applying', 'internship', 'employer'],
      weak: ['company', 'career', 'interview', 'resume', 'cv'],
    },
    template: {
      id: 'cover-letter.standard',
      variant: 'Standard',
      sections: [
        s('header', 'Header', true, 'Your contact details, the date, and the employer’s details.'),
        s('salutation', 'Salutation', true, 'Address a named person where you can.'),
        s('opening', 'Opening', true, 'Name the role and give one compelling reason you fit it.', ['Which role, and how did you find it?']),
        s('evidence', 'Evidence of fit', true, 'Two or three specific achievements that match the job’s main requirements.', ['Which requirements matter most for this role?', 'What have you done that proves you meet them?']),
        s('motivation', 'Why this organisation', true, 'Show you understand what they do and why you want to work there specifically.'),
        s('closing', 'Closing', true, 'Restate interest, invite next steps, and sign off.'),
      ],
      formatting: ['One page', 'Matches résumé header style', '250–400 words'],
    },
    commonMistakes: ['Repeating the résumé', 'Generic text that could go to any employer', 'Focusing on what you want rather than what you offer'],
    qualityCriteria: ['Tailored to the role', 'Specific evidence', 'Concise', 'Professional tone'],
  },
  {
    id: 'letter-of-recommendation',
    name: 'Letter of recommendation',
    familyId: 'correspondence',
    description: 'A letter in which you vouch for someone’s abilities and character for a specific opportunity.',
    purpose: 'Give a selection committee credible, first-hand evidence about a candidate.',
    audience: 'Admissions committees, employers, scholarship panels.',
    useCases: ['Graduate admissions', 'Job references', 'Scholarships', 'Awards'],
    keywords: {
      phrases: ['letter of recommendation', 'recommendation letter', 'reference letter', 'letter of reference'],
      strong: ['recommend', 'recommendation', 'reference', 'vouch', 'endorse', 'my student', 'my employee'],
      weak: ['student', 'colleague', 'candidate', 'supervisee'],
    },
    template: {
      id: 'letter-of-recommendation.standard',
      variant: 'Standard',
      sections: [
        s('header', 'Header and salutation', true, 'Your details, date, and the recipient or “To the Selection Committee”.'),
        s('relationship', 'Your relationship to the candidate', true, 'How you know them, in what capacity, and for how long.'),
        s('strengths', 'Strengths with evidence', true, 'Two or three qualities, each backed by a specific example only you could give.', ['What did the candidate do that impressed you most?']),
        s('comparison', 'Comparative assessment', false, 'How they compare with peers you have known, if you can say so honestly.'),
        s('fit', 'Fit for the opportunity', true, 'Why these qualities matter for this specific programme or role.'),
        s('closing', 'Closing and contact', true, 'A clear statement of your recommendation and an offer to be contacted.'),
      ],
      formatting: ['Institutional letterhead if available', 'One to two pages', 'Signed'],
    },
    commonMistakes: ['Generic praise without examples', 'Not addressing the specific opportunity', 'Unclear strength of endorsement'],
    qualityCriteria: ['Specific evidence', 'Credible relationship', 'Clear endorsement'],
  },
  {
    id: 'personal-statement',
    name: 'Personal statement',
    familyId: 'applications',
    description: 'A first-person essay explaining who you are, what you want to do, and why you are ready.',
    purpose: 'Persuade an admissions or selection panel to admit or select you.',
    audience: 'Admissions committees, scholarship panels.',
    useCases: ['University admissions', 'Graduate school', 'Medical school', 'Scholarships'],
    keywords: {
      phrases: ['personal statement', 'statement of purpose', 'admissions essay', 'application essay', 'why i want to'],
      strong: ['admissions', 'admission', 'personal', 'med school', 'medical school', 'graduate school', 'grad school', 'scholarship', 'university application'],
      weak: ['college', 'university', 'program', 'programme', 'apply', 'myself', 'motivation'],
    },
    template: {
      id: 'personal-statement.narrative',
      variant: 'Narrative',
      sections: [
        s('hook', 'Opening', true, 'Start with a specific moment or question that leads to your motivation. Avoid clichés.', ['What experience first drew you to this field?']),
        s('motivation', 'Motivation', true, 'Explain why this field or programme, in your own terms.'),
        s('preparation', 'Preparation and experience', true, 'Courses, research, work or other experience, with what you learned from each.'),
        s('fit', 'Why this programme', true, 'Specific features of the programme and how they connect to your goals.'),
        s('goals', 'Goals', true, 'Where you want this to lead.'),
        s('closing', 'Closing', true, 'Return to your opening thread and end with forward momentum.'),
      ],
      formatting: ['Respect the exact word or character limit', 'No headings in the final submission unless requested'],
    },
    commonMistakes: ['Listing achievements without reflection', 'Clichéd openings', 'Not answering the actual prompt', 'Exceeding the limit'],
    qualityCriteria: ['Authentic voice', 'Specific evidence', 'Answers the prompt', 'Coherent narrative'],
  },
  {
    id: 'project-proposal',
    name: 'Project proposal',
    familyId: 'proposals',
    description: 'Proposes a project and makes the case for approving and resourcing it.',
    purpose: 'Get a decision-maker to approve, fund or staff a project.',
    audience: 'Managers, sponsors, clients, committees.',
    useCases: ['Internal initiatives', 'Client pitches', 'Community projects', 'Funding requests'],
    keywords: {
      phrases: ['project proposal', 'business proposal', 'pitch a project', 'project plan'],
      strong: ['project', 'initiative', 'pitch', 'stakeholders', 'deliverables', 'budget', 'approve', 'approval'],
      weak: ['timeline', 'team', 'client', 'plan', 'resources', 'proposal'],
    },
    template: {
      id: 'project-proposal.standard',
      variant: 'Standard',
      sections: [
        s('summary', 'Executive summary', true, 'The problem, the proposed project, the cost and the expected benefit.'),
        s('problem', 'Problem or opportunity', true, 'What is wrong or possible now, with evidence.'),
        s('solution', 'Proposed solution', true, 'What you will do and why this approach.'),
        s('scope', 'Scope and deliverables', true, 'What is and is not included; concrete deliverables.'),
        s('plan', 'Timeline and milestones', true, 'Phases, milestones and dates.'),
        s('budget', 'Budget and resources', true, 'Costs, staff and equipment.'),
        s('risks', 'Risks and mitigation', false, 'Main risks and how you will handle them.'),
        s('success', 'Success measures', true, 'How you will know the project worked.'),
        s('ask', 'Decision requested', true, 'Exactly what you are asking the reader to approve.'),
      ],
      formatting: ['Clear headings', 'Tables for budget and timeline'],
    },
    commonMistakes: ['Unclear decision being requested', 'Benefits not quantified', 'Scope too vague'],
    qualityCriteria: ['Problem definition', 'Feasibility', 'Clear costs and outcomes', 'Explicit ask'],
  },
  {
    id: 'executive-summary',
    name: 'Executive summary',
    familyId: 'reports',
    description: 'A short, standalone summary of a longer document or situation for senior readers.',
    purpose: 'Let a busy decision-maker understand the essentials and act without reading everything.',
    audience: 'Executives, boards, investors.',
    useCases: ['Report summaries', 'Board updates', 'Business plans', 'Investor briefs'],
    keywords: {
      phrases: ['executive summary', 'exec summary', 'board summary', 'one-pager', 'one pager'],
      strong: ['summary', 'summarize', 'summarise', 'board', 'executives', 'leadership', 'brief', 'briefing'],
      weak: ['overview', 'quarterly', 'investors', 'highlights', 'results'],
    },
    template: {
      id: 'executive-summary.standard',
      variant: 'Standard',
      sections: [
        s('purpose', 'Purpose', true, 'One or two sentences: what this summarises and why it matters now.'),
        s('findings', 'Key findings', true, 'The three to five most important points, with numbers where possible.'),
        s('implications', 'Implications', true, 'What the findings mean for the organisation.'),
        s('recommendations', 'Recommendations', true, 'Specific actions, owners and timing.'),
        s('next', 'Next steps', false, 'What happens after the reader decides.'),
      ],
      formatting: ['One page where possible', 'Lead with the conclusion', 'Short paragraphs or bullets'],
    },
    commonMistakes: ['Too long', 'Background before conclusions', 'No recommendation'],
    qualityCriteria: ['Standalone', 'Concise', 'Decision-oriented'],
  },
].map((t) => ({ ...t, template: { ...t.template, provenance: STARTER_PROVENANCE } }));

/**
 * User templates (built from examples the user added) are stored as data and
 * registered here at runtime, so every view resolves them like built-in types.
 * Their ids are prefixed "user-" so they can never collide with built-ins.
 */
let USER_TYPES = [];

export function userTemplateToType(t) {
  const base = DOCUMENT_TYPES.find((d) => d.id === t.baseTypeId);
  return {
    id: `user-${t.id}`,
    name: t.name,
    familyId: base?.familyId ?? null,
    description: t.description || (base ? `Your version of the ${base.name.toLowerCase()} template.` : 'Your template.'),
    purpose: base?.purpose ?? '',
    audience: base?.audience ?? '',
    useCases: base?.useCases ?? [],
    keywords: { phrases: [], strong: [], weak: [] },
    template: {
      id: `user-${t.id}`,
      variant: 'Your template',
      sections: t.sections,
      formatting: base?.template.formatting ?? [],
      provenance: t.provenance,
    },
    commonMistakes: base?.commonMistakes ?? [],
    qualityCriteria: base?.qualityCriteria ?? [],
    userTemplate: t,
  };
}

export function setUserTemplates(list = []) {
  USER_TYPES = list.map(userTemplateToType);
}

export function getUserTypes() {
  return USER_TYPES;
}

export function getDocumentType(id) {
  return DOCUMENT_TYPES.find((t) => t.id === id) || USER_TYPES.find((t) => t.id === id) || null;
}

export function getFamily(id) {
  return FAMILIES.find((f) => f.id === id) || null;
}

/** A blank document has no template; it is a real, selectable option. */
export const BLANK_TYPE = {
  id: 'blank',
  name: 'Blank document',
  familyId: null,
  description: 'An empty document with no predefined structure.',
  template: { id: 'blank', variant: 'None', sections: [], formatting: [], provenance: null },
  commonMistakes: [],
  qualityCriteria: [],
};

export function getTypeOrBlank(id) {
  return getDocumentType(id) || BLANK_TYPE;
}
