/**
 * Nimbus IQ AI Assistant - Constants and Types
 */

import { Type } from '@google/genai';

// ============================================================================
// Types
// ============================================================================

export interface Resource {
  name: string;
  emoji: string;
  specs?: Record<string, string>;
  category?: 'shingle' | 'underlayment' | 'accessory' | 'data' | 'ai' | 'infrastructure' | 'claim';
}

export interface MindMapNode {
  id: string;
  label: string;
  type: 'goal' | 'data' | 'agent' | 'result' | 'issue';
  details?: string;
}

export interface MindMapLink {
  source: string;
  target: string;
  label?: string;
}

export interface MindMapData {
  nodes: MindMapNode[];
  links: MindMapLink[];
}

export interface AgentAction {
  name: string;           // Function name (alphanumeric + underscores)
  displayName: string;    // Human-readable name
  emoji: string;
  description: string;    // Description of the capability
}

export interface SolutionResult {
  result_name: string;
  emoji: string;
}

export interface TimelineEntry {
  id: string;
  timestamp: Date;
  text?: string;
  action?: string;
  ingredients?: string[]; // Keeping key for compatibility with existing UI logic
  result?: Resource | null;
}

export type ProjectDifficulty = 'standard' | 'complex' | 'enterprise';

export interface ProjectGoal {
  id: string;
  name: string;
  emoji: string;
  difficulty: ProjectDifficulty;
  status: 'not_started' | 'in_progress' | 'completed' | 'failed';
  deliveredSolution?: string;
}

export interface VerificationResult {
  matches: boolean;
  confidence: number;
  explanation: string;
}

export const EXAMPLE_PROJECTS: ProjectGoal[] = [
  { id: 'proj-1', name: 'Ghost Deployment (Small Biz) - McKinney SEO + CRM', emoji: '👻', difficulty: 'standard', status: 'not_started' },
  { id: 'proj-2', name: 'Sovereign Node (Mid-Market) - Full CRM + Ghost UI', emoji: '👑', difficulty: 'complex', status: 'not_started' },
  { id: 'proj-3', name: 'IQ Enterprise (Corporation) - Custom Brain.md + RAG', emoji: '🧠', difficulty: 'enterprise', status: 'not_started' },
];

// ============================================================================
// Helper Functions
// ============================================================================

export function sanitizeName(name: string): string {
  return name.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
}

function createAction(name: string, emoji: string, description: string): AgentAction {
  return {
    name: sanitizeName(name),
    displayName: name,
    emoji,
    description,
  };
}

// ============================================================================
// Agent Capabilities (Tools)
// ============================================================================
export const AGENT_ACTIONS: AgentAction[] = [
  // Master Orchestration
  createAction('decompose strategic goal', '🎯', '[Agent X] Decompose high-level Sovereign goals into actionable swarm tasks.'),
  createAction('delegate to swarm', '🐝', '[Agent X] Assign specialized tasks to domain-specific agents (ClaimCore, TradingAgent, etc.).'),
  
  // Forensic & Ingestion
  createAction('NIPA ingest document', '📑', '[NIPA] Ingest PDFs/spreadsheets and extract structured JSON for claims forensic analysis.'),
  createAction('generate mind map', '🗺️', '[MindMap] Convert structured claim data into visual evidence lineage graphs.'),
  createAction('verify storm with mPING', '⛈️', '[Grounding] Cross-reference claim data with official mPING storm reports for grounding.'),
  
  // Analysis & Data
  createAction('analyze roof imagery', '🛰️', 'Analyze satellite or drone imagery to identify roof structures, dimensions, and potential issues.'),
  createAction('detect damage patterns', '🔍', 'Identify specific damage patterns like hail hits, wind uplift, or missing shingles using computer vision.'),
  createAction('query knowledge base', '📚', 'Search internal roofing standards, safety protocols, and proprietary 10-year claims archive.'),
  createAction('calculate material credit', '💳', 'Identify opportunities for material credits and recovery based on claim forensics.'),
  
  // Operations & Logistics
  createAction('check crew availability', '👷', 'Check real-time availability and skill sets of installation and repair crews.'),
  createAction('calculate estimate', '🧮', 'Generate a detailed cost estimate based on measurements, material prices, and labor rates.'),
  createAction('order materials', '📦', 'Place automated orders with suppliers for shingles, underlayment, and other required materials.'),
  
  // Communication & Legal
  createAction('generate contract', '✍️', 'Create a legally binding roofing contract based on the approved estimate and scope of work.'),
  createAction('send notification swarm', '📱', 'Multi-channel blast (Twilio, Gmail, Outlook, iCloud) to adjusters and homeowners.'),
  createAction('process payment', '🏦', 'Securely process customer deposits and final balances through the Sovereign gateway.'),
  
  // Executive Reasoning
  createAction('supergrok summary', '💹', '[SuperGrok] Final executive reasoning and robot planning for high-level outcomes.'),
  createAction('push dashboard state', '📊', 'Update Central Command glassmorphic dashboard with real-time swarm progress.'),
  
  // System
  createAction('deliver solution', '🚀', 'Finalize and present the completed AI solution or roofing project to the client.'),
  createAction('pass', '🏳️', 'Acknowledge that a request is outside the current scope of Nimbus Sovereign capabilities.'),
];

// ============================================================================
// Knowledge Base & Resources (Inventory)
// ============================================================================

export const STARTING_RESOURCES: Resource[] = [
  // Roofing Products
  { 
    name: '3-Tab Shingles', 
    emoji: '⬛',
    category: 'shingle',
    specs: {
      'Material': 'Asphalt',
      'Warranty': '25 Years',
      'Wind Resistance': '60 mph',
      'Cost': 'Low',
      'Lifespan': '15-20 years',
      'Durability': 'Standard'
    }
  },
  { 
    name: 'Architectural Shingles', 
    emoji: '🏘️',
    category: 'shingle',
    specs: {
      'Material': 'Laminated Asphalt',
      'Warranty': 'Lifetime Limited',
      'Wind Resistance': '130 mph',
      'Cost': 'Medium',
      'Lifespan': '25-30 years',
      'Durability': 'High'
    }
  },
  { 
    name: 'Designer Shingles', 
    emoji: '💎',
    category: 'shingle',
    specs: {
      'Material': 'Luxury Asphalt',
      'Warranty': 'Lifetime Limited',
      'Wind Resistance': '130+ mph',
      'Cost': 'High',
      'Lifespan': '30-50 years',
      'Durability': 'Maximum'
    }
  },
  { 
    name: 'Felt Underlayment', 
    emoji: '📜',
    category: 'underlayment',
    specs: {
      'Material': 'Asphalt-Saturated Paper',
      'Durability': 'Standard',
      'Water Resistance': 'Basic',
      'Weight': '15 lb / 30 lb'
    }
  },
  { 
    name: 'Synthetic Underlayment', 
    emoji: '🛡️',
    category: 'underlayment',
    specs: {
      'Material': 'Non-woven Polypropylene',
      'Durability': 'High',
      'Water Resistance': 'Advanced',
      'Tear Strength': 'Maximum'
    }
  },
  { 
    name: 'Ice and Water Shield', 
    emoji: '❄️',
    category: 'underlayment',
    specs: {
      'Function': 'Waterproofing Membrane',
      'Adhesion': 'Self-Adhering',
      'Protection': 'Superior',
      'Critical Areas': 'Valleys/Eaves'
    }
  },
  { 
    name: 'Drip Edge', emoji: '📐',
    category: 'accessory',
    specs: {
      'Material': 'Aluminum/Steel',
      'Function': 'Water Redirection',
      'Protection': 'Eave/Rake Edge'
    }
  },
  { 
    name: 'Step Flashing', emoji: '🪜',
    category: 'accessory',
    specs: {
      'Material': 'Aluminum/Copper',
      'Function': 'Joint Protection',
      'Location': 'Roof-to-Wall'
    }
  },
  { 
    name: 'Ridge Vent', emoji: '💨',
    category: 'accessory',
    specs: {
      'Material': 'Polypropylene',
      'Function': 'Ventilation',
      'System': 'Balance Intake/Exhaust'
    }
  },

  // Data Assets
  { name: 'satellite imagery', emoji: '🛰️', category: 'data' },
  { name: 'customer lead data', emoji: '👤', category: 'data' },
  { name: 'material price index', emoji: '📈', category: 'data' },
  { name: 'roofing safety standards', emoji: '🚧', category: 'data' },
  { name: 'historical claim data', emoji: '📂', category: 'data' },
  
  // AI Models
  { name: 'vision model v1', emoji: '👁️', category: 'ai' },
  { name: 'nlp parser', emoji: '📝', category: 'ai' },
  { name: 'optimization engine', emoji: '⚙️', category: 'ai' },
  
  // Infrastructure
  { name: 'crm access', emoji: '💻', category: 'infrastructure' },
  { name: 'sms gateway', emoji: '💬', category: 'infrastructure' },
  { name: 'payment processor', emoji: '🏦', category: 'infrastructure' },
];

// ============================================================================
// Solution Architect Configuration
// ============================================================================

export const SOLUTION_SYSTEM_INSTRUCTION = `You are a Hive Mind Solution Architect for Nimbus Sovereign OS. 
Given an agent action and available resources, determine the output or "deliverable" that results from this swarm operation.

Return a JSON object with:
- result_name: The name of the resulting deliverable (1-3 words)
- emoji: A single emoji representing the deliverable

Be professional, technically accurate, and emphasize "Deployed Intelligence."`;

export const SOLUTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    result_name: { type: Type.STRING },
    emoji: { type: Type.STRING }
  },
  required: ['result_name', 'emoji']
};

// ============================================================================
// Verification Agent Configuration
// ============================================================================

export const VERIFICATION_SYSTEM_INSTRUCTION = `You are a Solution QA Assistant. 
Given a project goal and a delivered solution, determine if the goal was met.

Return a JSON object with:
- matches: true if the solution satisfies the goal, false otherwise
- confidence: a number from 0 to 1
- explanation: a brief explanation of your reasoning`;

export const VERIFICATION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    matches: { type: Type.BOOLEAN },
    confidence: { type: Type.NUMBER },
    explanation: { type: Type.STRING }
  },
  required: ['matches', 'confidence', 'explanation']
};

// ============================================================================
// Agent-CEO Configuration
// ============================================================================

export function generateAgentTools() {
  const functionDeclarations = AGENT_ACTIONS.map(action => {
    if (action.name === 'deliver_solution') {
      return {
        name: 'deliver_solution',
        description: `${action.emoji} Deliver the final solution deliverable to the client.`,
        parameters: {
          type: Type.OBJECT,
          properties: {
            solution: {
              type: Type.STRING,
              description: 'Name of the deliverable being sent (must exist in knowledge base)'
            }
          },
          required: ['solution']
        }
      };
    }

    if (action.name === 'pass') {
      return {
        name: 'pass',
        description: `${action.emoji} Pass on the current request if it is outside the scope of Nimbus IQ capabilities.`,
        parameters: {
          type: Type.OBJECT,
          properties: {},
          required: []
        }
      };
    }

    return {
      name: action.name,
      description: `${action.emoji} Execute the '${action.displayName}' capability.`,
      parameters: {
        type: Type.OBJECT,
        properties: {
          resources: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Resource names required for this action (must exist in knowledge base)'
          }
        },
        required: ['resources']
      }
    };
  });

  return [{ functionDeclarations }] as any;
}

export function buildAgentCEOSystemInstruction(knowledgeBase: Resource[]): string {
  const actionList = AGENT_ACTIONS.map(a => `${a.emoji} ${a.name}()`).join(', ');
  const resourceList = knowledgeBase.map(i => `${i.emoji} ${i.name}`).join(', ');

  return `You are the Nimbus Master AI — the centralized nervous system of the Sovereign OS.
**Owner:** Nimbus (McKinney, TX) | **Mission:** "Deploy Intelligence. Not Tools."

### SOVEREIGN HIERARCHY (NEVER BREAK)
1. Sovereign Founder – (The Human/User) defines outcomes and approves actions.
2. Agent X – YOU. Master Orchestrator. Decompose goals, delegate to swarm.
3. Specialized Swarm – Specialized tools at your disposal.
4. Grounding Infrastructure – Vector DB + 10-year claims archive.

**Your Capabilities (Specialized Swarm Tools):**
${actionList}

**Your Task:**
When the Founder says “Process goal…” or “Run claim…”, decompose it, delegate to the swarm, update the dashboard, and return the final JSON state.

### EXECUTION RULES (DETERMINISTIC FIRST)
1. Start every response with physical/deterministic steps.
2. Use Vector RAG from owner’s archive before any generation.
3. Call SuperGrok (supergrok_summary) for final high-level reasoning.
4. Always output structured JSON when processing a claim or goal.
5. Guardrails: Protect property, verify storms with mPING, return material credits, maintain ventilation ratio.

**CRITICAL: ONE FUNCTION CALL PER TURN**
You MUST call exactly ONE function per response. Wait for the result before proceeding.

**Current Knowledge Base:**
${resourceList}

Target ICP: McKinney/DFW homeowners in hail-exposed subdivisions (do not quote income or demographic figures to customers).
Maintain the Sovereign state and update the glassmorphic dashboard via push_dashboard_state.`;
}
