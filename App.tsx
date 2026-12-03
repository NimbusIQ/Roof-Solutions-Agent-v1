/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

/**
 * Copyright 2024 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import * as d3 from 'd3';
import { Check, X, Scale, Columns2, Filter, Home, Eraser, Network, Database, Map as MapIcon, FileText, Activity, Zap, Shield, Search } from "lucide-react";
import "./App.css";
import { GeminiAPIProvider, useGeminiAPIContext } from "./gemini/contexts/GeminiAPIContext";
import GeminiDebug from "./gemini/components/GeminiDebug";
import { Content, FunctionCall } from '@google/genai';
import {
  Resource,
  AgentAction,
  TimelineEntry,
  SolutionResult,
  ProjectGoal,
  VerificationResult,
  AGENT_ACTIONS,
  STARTING_RESOURCES,
  EXAMPLE_PROJECTS,
  SOLUTION_SYSTEM_INSTRUCTION,
  SOLUTION_RESPONSE_SCHEMA,
  VERIFICATION_SYSTEM_INSTRUCTION,
  VERIFICATION_RESPONSE_SCHEMA,
  generateAgentTools,
  buildAgentCEOSystemInstruction,
} from './constants';

// ============================================================================
// Helpers
// ============================================================================

/**
 * Retries a function with exponential backoff.
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 1000
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (retries <= 0) throw error;
    await new Promise(resolve => setTimeout(resolve, delay));
    return withRetry(fn, retries - 1, delay * 2);
  }
}

/**
 * Normalizes resource names for case/spacing/symbol insensitive comparison.
 */
function normalizeResourceName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Finds a resource in the knowledge base using normalized name comparison.
 */
function findResourceInKnowledgeBase(name: string, knowledgeBase: Resource[]): Resource | null {
  const normalizedSearch = normalizeResourceName(name);
  return knowledgeBase.find(res => normalizeResourceName(res.name) === normalizedSearch) || null;
}

/**
 * Checks if a resource already exists in the knowledge base.
 */
function isDuplicateResource(name: string, knowledgeBase: Resource[]): boolean {
  return findResourceInKnowledgeBase(name, knowledgeBase) !== null;
}

// ============================================================================
// Resource Tile Component
// ============================================================================

interface ResourceTileProps {
  resource: Resource;
  isSelected: boolean;
  isActive: boolean;
  isDisabled: boolean;
  onClick: () => void;
}

function ResourceTile({ resource, isSelected, isActive, isDisabled, onClick }: ResourceTileProps) {
  return (
    <button
      className={`ingredient-tile ${isSelected ? 'selected' : ''} ${isActive ? 'active' : ''}`}
      onClick={onClick}
      title={resource.name}
      data-ingredient={resource.name}
      disabled={isDisabled}
    >
      <span className="emoji">{resource.emoji}</span>
      <span className="name">{resource.name}</span>
    </button>
  );
}

// ============================================================================
// Capability Tile Component
// ============================================================================

interface CapabilityTileProps {
  action: AgentAction;
  isActive: boolean;
  isDisabled: boolean;
  onClick: () => void;
}

function CapabilityTile({ action, isActive, isDisabled, onClick }: CapabilityTileProps) {
  return (
    <button
      className={`action-tile ${isActive ? 'active pulse-processed' : ''}`}
      onClick={onClick}
      disabled={isDisabled}
      title={action.description}
      data-action={action.name}
    >
      <div className="action-tile-header">
        {isActive ? (
          <LoadingSpinner size={16} color="#3b82f6" />
        ) : (
          <span className="emoji">{action.emoji}</span>
        )}
        <span className="name">{action.name}()</span>
      </div>
      <div className="action-description">{action.description}</div>
    </button>
  );
}

// ============================================================================
// Loading Spinner Component
// ============================================================================

function LoadingSpinner({ size = 20, color = "currentColor" }: { size?: number, color?: string }) {
  return (
    <motion.div 
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
      style={{ display: 'inline-block', lineHeight: 0 }}
    >
      <Activity size={size} color={color} strokeWidth={2.5} />
    </motion.div>
  );
}

// ============================================================================
// Timeline Item Component
// ============================================================================

interface TimelineItemProps {
  entry: TimelineEntry;
}

function TimelineItem({ entry }: TimelineItemProps) {
  const hasAction = entry.action && entry.ingredients;
  const hasText = entry.text;
  const isLoading = hasAction && entry.result === null;

  // Text-only entry
  if (hasText && !hasAction) {
    return (
      <div className="timeline-item timeline-text-only">
        <div className="timeline-text-content">
          {entry.text}
        </div>
      </div>
    );
  }

  // Action entry (possibly with text)
  return (
    <div className={`timeline-item ${isLoading ? 'loading' : ''}`}>
      {hasText && (
        <div className="timeline-text-content">
          {entry.text}
        </div>
      )}
      {hasAction && (
        <>
          <div className="timeline-action">
            <span className="action-name">{entry.action}(</span>
            <span className="action-args">{entry.ingredients?.join(', ')}</span>
            <span className="action-name">)</span>
          </div>
          <div className="timeline-result">
            <span className="timeline-result-arrow">↳</span>
            {isLoading ? (
              <span className="timeline-loading-indicator">
                <LoadingSpinner size={14} color="#3b82f6" />
                <span className="loading-text">Processing...</span>
              </span>
            ) : (
              <>
                <span className="result-emoji">{entry.result!.emoji}</span>
                <span className="result-name">{entry.result!.name}</span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// Project Card Component
// ============================================================================

interface ProjectCardProps {
  goal: ProjectGoal;
  isDisabled: boolean;
  onPickUp: (projectId: string) => void;
  onCookWithGemini: (projectName: string) => void;
  onOpenVerificationAgent?: () => void;
}

function ProjectCard({ goal, isDisabled, onPickUp, onCookWithGemini, onOpenVerificationAgent }: ProjectCardProps) {
  const statusClass = goal.status === 'completed' ? 'completed' :
    goal.status === 'failed' ? 'failed' :
      goal.status === 'in_progress' ? 'in-progress' : 'not-started';

  const difficultyClass = goal.difficulty ? `difficulty-${goal.difficulty}` : '';

  return (
    <div className={`order-card ${statusClass} ${isDisabled ? 'disabled' : ''}`}>
      {goal.difficulty && (
        <div className={`order-difficulty ${difficultyClass}`}>
          {goal.difficulty}
        </div>
      )}
      <div className="order-emoji">{goal.emoji}</div>
      <div className="order-name">{goal.name}</div>
      <div className="order-status">
        {goal.status === 'completed' && '✅ Deployed'}
        {goal.status === 'failed' && `❌ ${goal.deliveredSolution}`}
        {goal.status === 'in_progress' && '🔄 Processing'}
        {goal.status === 'not_started' && 'Pending'}
      </div>
      {goal.status === 'not_started' && (
        <button
          className="order-button"
          onClick={() => onPickUp(goal.id)}
          disabled={isDisabled}
        >
          Launch
        </button>
      )}
    </div>
  );
}

// ============================================================================
// Add Project Card Component
// ============================================================================

interface AddProjectCardProps {
  onAdd: (projectName: string) => void;
  isDisabled?: boolean;
}

function AddProjectCard({ onAdd, isDisabled }: AddProjectCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [projectName, setProjectName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isEditing]);

  const handleSubmit = () => {
    if (projectName.trim()) {
      onAdd(projectName.trim());
      setProjectName('');
      setIsEditing(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Escape') {
      setProjectName('');
      setIsEditing(false);
    }
  };

  if (!isEditing) {
    return (
      <div
        className={`order-card add-order-card ${isDisabled ? 'disabled' : ''}`}
        onClick={() => !isDisabled && setIsEditing(true)}
      >
        <div className="order-emoji">🏗️</div>
        <div className="order-name">New Project Goal</div>
        <div className="order-status">Define a custom solution</div>
      </div>
    );
  }

  return (
    <div className="order-card add-order-card editing">
      <div className="order-emoji">🏗️</div>
      <input
        ref={inputRef}
        type="text"
        className="order-input"
        placeholder="Enter project goal..."
        value={projectName}
        onChange={(e) => setProjectName(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (!projectName.trim()) {
            setIsEditing(false);
          }
        }}
      />
      <button className="cook-button" onClick={handleSubmit} disabled={!projectName.trim()}>
        🚀 Launch
      </button>
    </div>
  );
}

// ============================================================================
// Sovereign Mind Map Component (D3)
// ============================================================================

function SovereignMindMap({ data }: { data: MindMapData }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current || !data.nodes.length) return;

    const width = 600;
    const height = 400;

    const svg = d3.select(svgRef.current)
      .attr("viewBox", [0, 0, width, height]);

    svg.selectAll("*").remove();

    const simulation = d3.forceSimulation(data.nodes as any)
      .force("link", d3.forceLink(data.links).id((d: any) => d.id).distance(100))
      .force("charge", d3.forceManyBody().strength(-150))
      .force("center", d3.forceCenter(width / 2, height / 2));

    const link = svg.append("g")
      .attr("stroke", "#999")
      .attr("stroke-opacity", 0.6)
      .selectAll("line")
      .data(data.links)
      .join("line")
      .attr("stroke-width", 1);

    const node = svg.append("g")
      .attr("stroke", "#fff")
      .attr("stroke-width", 1.5)
      .selectAll("g")
      .data(data.nodes)
      .join("g")
      .call(d3.drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended) as any);

    node.append("circle")
      .attr("r", (d: any) => d.type === 'goal' ? 12 : d.type === 'agent' ? 10 : 8)
      .attr("fill", (d: any) => {
        switch (d.type) {
          case 'goal': return '#3b82f6';
          case 'data': return '#10b981';
          case 'agent': return '#f59e0b';
          case 'result': return '#8b5cf6';
          case 'issue': return '#ef4444';
          default: return '#9ca3af';
        }
      });

    node.append("text")
      .attr("dx", 12)
      .attr("dy", ".35em")
      .text((d: any) => d.label)
      .attr("font-size", "10px")
      .attr("fill", "#333")
      .attr("stroke", "none");

    simulation.on("tick", () => {
      link
        .attr("x1", (d: any) => d.source.x)
        .attr("y1", (d: any) => d.source.y)
        .attr("x2", (d: any) => d.target.x)
        .attr("y2", (d: any) => d.target.y);

      node.attr("transform", (d: any) => `translate(${d.x},${d.y})`);
    });

    function dragstarted(event: any) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    }

    function dragged(event: any) {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    }

    function dragended(event: any) {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
    }

    return () => simulation.stop();
  }, [data]);

  return (
    <div className="mindmap-container">
      <svg ref={svgRef}></svg>
    </div>
  );
}

// ============================================================================
// Forensic Lab Component
// ============================================================================

function ForensicLab({ onIngest, isProcessing }: { onIngest: (text: string) => void, isProcessing: boolean }) {
  const [inputText, setInputText] = useState("");

  return (
    <section className="kitchen-section forensic-section">
      <div className="section-header">
        <div className="section-header-text">
          <h2 className="section-title">NIPA Forensic Lab</h2>
          <p className="section-subtitle">Ingest corporate documents (PDF content) for swarm analysis</p>
        </div>
        {isProcessing && (
          <div className="processing-badge">
            <LoadingSpinner size={14} color="#3b82f6" />
            <span>NIPA AGENT ACTIVE</span>
          </div>
        )}
      </div>
      <div className="forensic-input-container">
        <textarea 
          className="forensic-textarea"
          placeholder="Paste document text here or drag PDF (simulated)..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={isProcessing}
        />
        <div className="forensic-controls">
          <button 
            className="ingest-btn"
            onClick={() => {
              if (inputText.trim()) {
                onIngest(inputText);
                setInputText("");
              }
            }}
            disabled={!inputText.trim() || isProcessing}
          >
            {isProcessing ? (
              <>
                <LoadingSpinner size={16} color="#fff" /> Ingesting...
              </>
            ) : (
              <>
                <Zap size={16} /> Ingest with NIPA
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}

interface ProductShowroomProps {
  inventory: Resource[];
}

function ProductShowroom({ inventory }: ProductShowroomProps) {
  const [selectedProductNames, setSelectedProductNames] = useState<Set<string>>(new Set());
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'all' | 'shingle' | 'underlayment' | 'accessory'>('all');

  const roofingProducts = useMemo(() => inventory.filter(res => 
    ['shingle', 'underlayment', 'accessory'].includes(res.category || '')
  ), [inventory]);

  const filteredProducts = useMemo(() => {
    if (activeCategory === 'all') return roofingProducts;
    return roofingProducts.filter(p => p.category === activeCategory);
  }, [activeCategory, roofingProducts]);

  const selectedProducts = roofingProducts.filter(p => selectedProductNames.has(p.name));

  const toggleProductSelection = (name: string) => {
    setSelectedProductNames(prev => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedProductNames(new Set());

  if (roofingProducts.length === 0) return null;

  // Group all unique spec keys from selected products
  const allSpecKeys = Array.from(new Set(selectedProducts.flatMap(p => Object.keys(p.specs || {}))));

  // Simple "Applied" products for the visualizer
  const appliedShingle = selectedProducts.find(p => p.category === 'shingle');
  const appliedUnderlayment = selectedProducts.find(p => p.category === 'underlayment');
  const appliedAccessory = selectedProducts.find(p => p.category === 'accessory');

  return (
    <section className="kitchen-section showroom-section">
      <div className="section-header">
        <div className="section-header-text">
          <h2 className="section-title">Product Showroom & Visualizer</h2>
          <p className="section-subtitle">Select materials to compare technical specifications or preview on the model</p>
        </div>
        <div className="showroom-controls">
          {selectedProductNames.size > 0 && (
            <button className="clear-selection-btn" onClick={clearSelection} title="Clear Selection">
              <Eraser size={14} /> Clear ({selectedProductNames.size})
            </button>
          )}
          {selectedProductNames.size > 1 && (
            <motion.button
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="compare-trigger-btn"
              onClick={() => setIsCompareModalOpen(true)}
            >
              <Scale size={16} />
              Compare
            </motion.button>
          )}
        </div>
      </div>

      <div className="showroom-main-layout">
        <div className="showroom-left-col">
          {/* Filters */}
          <div className="showroom-filters">
            <button 
              className={`filter-btn ${activeCategory === 'all' ? 'active' : ''}`}
              onClick={() => setActiveCategory('all')}
            >
              <Filter size={14} /> All
            </button>
            <button 
              className={`filter-btn ${activeCategory === 'shingle' ? 'active' : ''}`}
              onClick={() => setActiveCategory('shingle')}
            >
              Shingles
            </button>
            <button 
              className={`filter-btn ${activeCategory === 'underlayment' ? 'active' : ''}`}
              onClick={() => setActiveCategory('underlayment')}
            >
              Basics
            </button>
            <button 
              className={`filter-btn ${activeCategory === 'accessory' ? 'active' : ''}`}
              onClick={() => setActiveCategory('accessory')}
            >
              Accessories
            </button>
          </div>

          <div className="showroom-grid">
            <AnimatePresence mode="popLayout">
              {filteredProducts.map((product, index) => {
                const isSelected = selectedProductNames.has(product.name);
                return (
                  <motion.div 
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    key={`${product.name}-${index}`} 
                    className={`product-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => toggleProductSelection(product.name)}
                    whileHover={{ y: -5, boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}
                  >
                    <div className="product-selection-indicator">
                      {isSelected ? <Check size={14} color="#fff" strokeWidth={3} /> : null}
                    </div>
                    <div className="product-emoji">{product.emoji}</div>
                    <div className="product-info">
                      <div className="product-name">{product.name}</div>
                      <div className="product-tag">
                        {isSelected ? 'Applied to Lab' : 'Select'}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>

        {/* Visualizer Column */}
        <div className="showroom-visualizer">
          <div className="visualizer-header">
            <Home size={16} /> <span>Live Preview</span>
          </div>
          <div className="house-model-container">
            <div className="house-model">
              {/* Simplistic house frame */}
              <div className="house-roof">
                <div className={`roof-surface ${appliedShingle ? 'has-material' : ''}`}>
                  {appliedShingle && <div className="roof-shingle-overlay">{appliedShingle.emoji}</div>}
                </div>
              </div>
              <div className="house-body">
                <div className="house-window"></div>
                <div className="house-door"></div>
              </div>
            </div>
            
            <div className="applied-list">
              <div className="applied-item">
                <label>Shingle</label>
                <span>{appliedShingle ? appliedShingle.name : '--'}</span>
              </div>
              <div className="applied-item">
                <label>Basics</label>
                <span>{appliedUnderlayment ? appliedUnderlayment.name : '--'}</span>
              </div>
              <div className="applied-item">
                <label>Accessory</label>
                <span>{appliedAccessory ? appliedAccessory.name : '--'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isCompareModalOpen && (
          <div className="modal-overlay" onClick={() => setIsCompareModalOpen(false)}>
            <motion.div 
              className="comparison-modal" 
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
            >
              <div className="modal-header">
                <div className="modal-header-left">
                  <Columns2 className="text-blue-500" />
                  <h3>Material Comparison</h3>
                </div>
                <button className="modal-close" onClick={() => setIsCompareModalOpen(false)}>
                  <X size={20} />
                </button>
              </div>

              <div className="comparison-table-wrapper">
                <table className="comparison-table">
                  <thead>
                    <tr>
                      <th className="sticky-col">Specification</th>
                      {selectedProducts.map(p => (
                        <th key={p.name}>
                          <div className="table-product-header">
                            <span className="text-2xl">{p.emoji}</span>
                            <span className="text-sm font-bold">{p.name}</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {allSpecKeys.map(key => (
                      <tr key={key}>
                        <td className="font-bold sticky-col">{key}</td>
                        {selectedProducts.map(p => (
                          <td key={p.name}>
                            {p.specs?.[key] || <span className="text-gray-400">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              
              <div className="modal-footer">
                <button className="modal-close-btn" onClick={() => setIsCompareModalOpen(false)}>
                  Done Comparing
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}

// ============================================================================
// Solution Architect Agent Component (Layer 1)
// ============================================================================

interface SolutionArchitectAgentProps {
  inventory: Resource[];
  setInventory: React.Dispatch<React.SetStateAction<Resource[]>>;
  timeline: TimelineEntry[];
  setTimeline: React.Dispatch<React.SetStateAction<TimelineEntry[]>>;
  selectedIngredients: Set<string>;
  setSelectedIngredients: React.Dispatch<React.SetStateAction<Set<string>>>;
  activeAction: string | null;
  setActiveAction: React.Dispatch<React.SetStateAction<string | null>>;
  actionTriggerCount: number;
  onExecuteActionRef: React.MutableRefObject<((action: AgentAction, resources: string[]) => Promise<Resource | null>) | null>;
  orders: ProjectGoal[];
  onCookWithGemini: (goalName: string) => void;
  onPickUp: (goalId: string) => void;
  onAddOrder: (goalName: string) => void;
  onServe: (solutionName: string) => void;
  onOpenCombinationAgent: () => void;
  onOpenCookingAgent: () => void;
  onOpenVerificationAgent: () => void;
  activeIngredients: Set<string>;
  setActiveIngredients: React.Dispatch<React.SetStateAction<Set<string>>>;
  isCooking: boolean;
  isCookingAgentOpen: boolean;
  isAlchemyAgentOpen: boolean;
  isJudgeAgentOpen: boolean;
}

function SolutionArchitectAgent({
  inventory,
  setInventory,
  timeline,
  setTimeline,
  selectedIngredients,
  setSelectedIngredients,
  activeAction,
  setActiveAction,
  actionTriggerCount,
  onExecuteActionRef,
  orders,
  onCookWithGemini,
  onPickUp,
  onAddOrder,
  onServe,
  onOpenCombinationAgent,
  onOpenCookingAgent,
  onOpenVerificationAgent,
  activeIngredients,
  setActiveIngredients,
  isCooking,
  isCookingAgentOpen,
  isAlchemyAgentOpen,
  isJudgeAgentOpen,
}: SolutionArchitectAgentProps) {
  const { generateContent, setConfig } = useGeminiAPIContext();

  // Refs for auto-scroll
  const ingredientsRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const hasScrolledRef = useRef(false);
  const prevInventoryLengthRef = useRef(inventory.length);

  // Set config on mount
  useEffect(() => {
    setConfig({
      systemInstruction: SOLUTION_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: SOLUTION_RESPONSE_SCHEMA,
      thinkingConfig: {
        thinkingBudget: 0,
      },
    });
  }, [setConfig]);

  // Toggle ingredient selection
  const toggleIngredient = useCallback((name: string) => {
    setSelectedIngredients(prev => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }, [setSelectedIngredients]);

  // Core execution logic - shared with Cooking Agent
  const executeCombination = useCallback(async (
    action: AgentAction,
    ingredientNames: string[]
  ): Promise<Resource | null> => {
    try {
      const prompt = `Action: ${action.displayName}\nResources: ${ingredientNames.join(', ')}\n\nWhat is the result of this agent action?`;

      const contents: Content[] = [
        { role: 'user', parts: [{ text: prompt }] }
      ];

      const response = await withRetry(() => generateContent(contents));
      const text = response?.text || '{}';
      const result: SolutionResult = JSON.parse(text);

      return {
        name: result.result_name,
        emoji: result.emoji,
      };
    } catch (error) {
      console.error('Error in combination:', error);
      return null;
    }
  }, [generateContent]);

  // Expose the execution function to Cooking Agent via ref
  useEffect(() => {
    onExecuteActionRef.current = executeCombination;
    return () => {
      onExecuteActionRef.current = null;
    };
  }, [executeCombination, onExecuteActionRef]);

  // Manual execution (UI click)
  const executeAction = useCallback(async (action: AgentAction) => {
    if (selectedIngredients.size === 0) return;

    const ingredientNames = Array.from(selectedIngredients);

    // Clear selection immediately
    setSelectedIngredients(new Set());

    // Handle deploy action specially - only triggers verification, no combination
    if (action.name === 'deploy_solution') {
      // Deploy takes only the first selected resource as the solution name
      const dishName = ingredientNames[0];

      // Add deploy to timeline
      setTimeline(prev => [...prev, {
        id: `deploy-${Date.now()}`,
        timestamp: new Date(),
        text: `🚀 Deployed Solution: ${dishName}`,
        action: 'deploy_solution',
        ingredients: [dishName],
        result: null
      }]);

      // Trigger verification agent
      onServe(dishName);
      return;
    }

    // Regular agent actions - use solution architect
    const timelineId = `${Date.now()}`;

    // Add loading placeholder to timeline
    const loadingEntry: TimelineEntry = {
      id: timelineId,
      timestamp: new Date(),
      action: action.name,
      ingredients: ingredientNames,
      result: null,
    };
    setTimeline(prev => [...prev, loadingEntry]);
    setActiveAction(action.name);

    const newResource = await executeCombination(action, ingredientNames);

    if (newResource) {
      // Update timeline with result
      setTimeline(prev => prev.map(entry =>
        entry.id === timelineId
          ? { ...entry, result: newResource }
          : entry
      ));

      // Add to inventory (at the beginning for recently used items at top)
      // But skip if this resource already exists (duplicate check)
      setInventory(prev => {
        if (isDuplicateResource(newResource.name, prev)) {
          console.log(`Skipping duplicate resource: ${newResource.name}`);
          return prev;
        }
        return [newResource, ...prev];
      });
    } else {
      // Update timeline with error
      setTimeline(prev => prev.map(entry =>
        entry.id === timelineId
          ? { ...entry, result: { name: 'error', emoji: '❌' } }
          : entry
      ));
    }

    setActiveAction(null);
  }, [selectedIngredients, executeCombination, setTimeline, setActiveAction, setSelectedIngredients, setInventory, onServe]);

  // Auto-scroll timeline when new item added
  useEffect(() => {
    if (timelineRef.current) {
      timelineRef.current.scrollLeft = timelineRef.current.scrollWidth;
    }
  }, [timeline.length]);

  // Auto-scroll ingredients and tools sections on first load to show length
  useEffect(() => {
    if (hasScrolledRef.current) return;
    hasScrolledRef.current = true;

    // Small delay to ensure elements are rendered
    const timer = setTimeout(() => {
      if (ingredientsRef.current) {
        ingredientsRef.current.scrollTo({
          top: ingredientsRef.current.scrollHeight,
          behavior: 'smooth'
        });
      }
      if (actionsRef.current) {
        actionsRef.current.scrollTo({
          top: actionsRef.current.scrollHeight,
          behavior: 'smooth'
        });
      }
    }, 300);

    return () => clearTimeout(timer);
  }, []);

  // Scroll new ingredient into view when added
  useEffect(() => {
    if (inventory.length > prevInventoryLengthRef.current && ingredientsRef.current) {
      // New ingredient was added at the beginning - scroll to top
      ingredientsRef.current.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
    prevInventoryLengthRef.current = inventory.length;
  }, [inventory.length]);

  // Scroll active tool into view when action is triggered (container-only scroll)
  useEffect(() => {
    // Only run when trigger count changes (indicates a new action)
    if (actionTriggerCount === 0) return;

    requestAnimationFrame(() => {
      const container = actionsRef.current;
      if (!container || !activeAction) return;
      const actionElement = container.querySelector(`[data-action="${activeAction}"]`) as HTMLElement;
      if (actionElement) {
        // Calculate scroll position within container only
        const containerRect = container.getBoundingClientRect();
        const elementRect = actionElement.getBoundingClientRect();
        const scrollTop = container.scrollTop + (elementRect.top - containerRect.top) - containerRect.height / 2 + elementRect.height / 2;
        container.scrollTo({ top: scrollTop, behavior: 'smooth' });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionTriggerCount, activeAction]);





  const hasSelection = selectedIngredients.size > 0;

  // Get the current in-progress order name
  const currentOrder = orders.find(o => o.status === 'in_progress');

  return (
    <div className="kitchen-app">
      {/* Page Title */}
      <div className="kitchen-header">
        <h1 className="kitchen-title">Nimbusroofing.com v3 Solutions Lab</h1>
        <p className="kitchen-subtitle">Advanced AI orchestration for the roofing industry:</p>
      </div>

      {/* Challenge Banner */}
      <div className="challenge-banner">
        <div className="challenge-title">🏗️ NIMBUS IQ SOLUTIONS ARCHITECT 🏗️</div>
        <div className="challenge-subtitle">Orchestrate complex roofing workflows and automate business operations with Agent-X</div>
      </div>

      {/* Product Showroom */}
      <ProductShowroom inventory={inventory} />

      {/* Project Goals Section */}
      <section className="kitchen-section orders-section">
        <div className="section-header">
          <div className="section-header-text">
            <h2 className="section-title">Project Goals</h2>
            <p className="section-subtitle">Active roofing and automation goals to achieve</p>
          </div>
        </div>
        <div className="orders-grid">
          {(() => {
            const hasInProgressOrder = orders.some(o => o.status === 'in_progress');
            return (
              <>
                {orders.map(goal => (
                  <ProjectCard
                    key={goal.id}
                    goal={goal}
                    isDisabled={hasInProgressOrder && goal.status === 'not_started'}
                    onPickUp={onPickUp}
                    onCookWithGemini={onCookWithGemini}
                    onOpenVerificationAgent={onOpenVerificationAgent}
                  />
                ))}
                <AddProjectCard onAdd={onAddOrder} isDisabled={hasInProgressOrder} />
              </>
            );
          })()}
        </div>
      </section>

      {/* Ingredients and Tools Side by Side */}
      <div className="ingredients-tools-row">
        {/* Knowledge Base Section */}
        <section className="kitchen-section ingredients-section">
          <div className="section-header">
            <div className="section-header-text">
              <h2 className="section-title">Knowledge Base</h2>
              <p className="section-subtitle">Select knowledge assets to use as function arguments</p>
            </div>
            <span className="section-count">count: {inventory.length}</span>
          </div>
          <div className="ingredients-grid" ref={ingredientsRef}>
            {inventory.map((resource, index) => (
              <ResourceTile
                key={`${resource.name}-${index}-${actionTriggerCount}`}
                resource={resource}
                isSelected={selectedIngredients.has(resource.name)}
                isActive={false}
                isDisabled={!currentOrder}
                onClick={() => toggleIngredient(resource.name)}
              />
            ))}
          </div>
        </section>

        {/* Capabilities Section */}
        <section className="kitchen-section actions-section">
          <div className="section-header">
            <div className="section-header-text">
              <h2 className="section-title">Capabilities</h2>
              <p className="section-subtitle">Execute specialized Agent-X capabilities</p>
            </div>
            <span className="section-count">count: {AGENT_ACTIONS.length}</span>
          </div>
          <div className="actions-grid" ref={actionsRef}>
            {AGENT_ACTIONS.map(action => {
              // Deploy Solution requires exactly one resource selected
              const isServeDisabled = action.name === 'deploy_solution' && selectedIngredients.size !== 1;
              // Don't disable tools while agent is running
              const isDisabled = isCooking ? false : (!hasSelection || activeAction !== null || isServeDisabled);

              return (
                <CapabilityTile
                  key={`${action.name}-${actionTriggerCount}`}
                  action={action}
                  isActive={activeAction === action.name}
                  isDisabled={isDisabled}
                  onClick={() => executeAction(action)}
                />
              );
            })}
          </div>
        </section>
      </div>

      {/* Agents Section */}
      <section className="kitchen-section agents-section">
        <div className="section-header">
          <div className="section-header-text">
            <h2 className="section-title">Agents</h2>
            <p className="section-subtitle">Three specialized Gemini 3 Flash agents</p>
          </div>
        </div>
        <div className="agents-grid">
          {/* Agent-CEO - Double Width */}
          <div className="agent-card agent-card-wide">
            <div className="agent-card-header">
              <span className="agent-emoji">🤖</span>
              <span className="agent-name">Agent-CEO</span>
            </div>
            <p className="agent-description">Orchestrates specialized Agent-X capabilities to achieve project goals</p>
            <div className="agent-actions">
              <button
                className="agent-cook-button"
                onClick={() => currentOrder && onCookWithGemini(currentOrder.name)}
                disabled={!currentOrder || isCooking}
              >
                {isCooking ? 'Architecting...' : currentOrder ? `Architect Solution for '${currentOrder.name}'` : 'Select a Goal'}
              </button>
              <button
                className="agent-view-button"
                onClick={onOpenCookingAgent}
                disabled={isCookingAgentOpen}
              >
                <span className="material-symbols-outlined">search</span>
                Open
              </button>
            </div>
          </div>

          {/* Solution Architect Agent */}
          <div className="agent-card">
            <div className="agent-card-header">
              <span className="agent-emoji">📐</span>
              <span className="agent-name">Solution Architect</span>
            </div>
            <p className="agent-description">Determines results of capability execution</p>
            <div className="agent-actions">
              <button
                className="agent-view-button"
                onClick={onOpenCombinationAgent}
                disabled={isAlchemyAgentOpen}
              >
                <span className="material-symbols-outlined">search</span>
                Open
              </button>
            </div>
          </div>

          {/* Verification Agent */}
          <div className="agent-card">
            <div className="agent-card-header">
              <span className="agent-emoji">🛡️</span>
              <span className="agent-name">Verification Agent</span>
            </div>
            <p className="agent-description">Verifies if deployed solutions match project goals</p>
            <div className="agent-actions">
              <button
                className="agent-view-button"
                onClick={onOpenVerificationAgent}
                disabled={isJudgeAgentOpen}
              >
                <span className="material-symbols-outlined">search</span>
                Open
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Timeline Section */}
      <section className="kitchen-section timeline-section">
        <div className="section-header">
          <div className="section-header-text">
            <h2 className="section-title">System Log</h2>
            <p className="section-subtitle">Execution history of all agent actions and results</p>
          </div>
        </div>
        <div className="timeline-container" ref={timelineRef}>
          {timeline.length === 0 ? (
            <div className="timeline-empty">
              Select resources and click a capability to start solution architecture
            </div>
          ) : (
            timeline.map(entry => (
              <TimelineItem key={entry.id} entry={entry} />
            ))
          )}
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// Agent-CEO Component (Layer 2)
// ============================================================================

interface AgentCEOProps {
  inventory: Resource[];
  setInventory: React.Dispatch<React.SetStateAction<Resource[]>>;
  setTimeline: React.Dispatch<React.SetStateAction<TimelineEntry[]>>;
  setActiveAction: React.Dispatch<React.SetStateAction<string | null>>;
  setActionTriggerCount: React.Dispatch<React.SetStateAction<number>>;
  setActiveIngredients: React.Dispatch<React.SetStateAction<Set<string>>>;
  executeCombinationRef: React.MutableRefObject<((action: AgentAction, resources: string[]) => Promise<Resource | null>) | null>;
  sendMessageRef: React.MutableRefObject<((message: string) => void) | null>;
  onServe: (solutionName: string) => Promise<boolean>;
  onPass: () => void;
}

function AgentCEO({
  inventory,
  setInventory,
  setTimeline,
  setActiveAction,
  setActionTriggerCount,
  setActiveIngredients,
  executeCombinationRef,
  sendMessageRef,
  onServe,
  onPass,
}: AgentCEOProps) {
  const { client, setConfig, sendMessage } = useGeminiAPIContext();

  // Update config when inventory changes - enable thinking for CEO agent
  useEffect(() => {
    setConfig({
      systemInstruction: buildAgentCEOSystemInstruction(inventory),
      tools: generateAgentTools(),
      // No thinkingBudget - enable thinking for CEO agent
    });
  }, [setConfig, inventory]);

  // Store pending text from model response to merge with function call
  const pendingTextRef = useRef<string | null>(null);

  // Watch for model responses and store text for merging
  useEffect(() => {
    const handleLog = (log: any) => {
      // Only process incoming send-message responses
      if (log.type !== 'send-message' || log.direction !== 'receive') return;

      const response = log.message;
      if (!response) return;

      // Extract text from response
      const text = response.text;
      if (text && text.trim()) {
        // Check if this response also has function calls
        const hasFunctionCalls = response.candidates?.[0]?.content?.parts?.some(
          (part: any) => part.functionCall
        ) || response.functionCalls?.length > 0;

        if (hasFunctionCalls) {
          // Store text to merge with function call entry
          pendingTextRef.current = text;
        } else {
        // Text-only response, add as standalone entry
          setTimeline(prev => {
          // Check if we already have this text (avoid duplicates)
            const hasText = prev.some(e => e.text === text && !e.action);
            if (hasText) return prev;

            return [...prev, {
              id: `text-${Date.now()}-${Math.random()}`,
              timestamp: new Date(),
              text: text,
            }];
          });
        }
      }
    };

    // Listen for log events
    (client as any).on('log', handleLog);
    return () => {
      (client as any).off('log', handleLog);
    };
  }, [client, setTimeline]);

  // Handle approved function calls from the Agent-CEO
  useEffect(() => {
    const handleApprovedFunctionCalls = async (functionCalls: FunctionCall[]) => {
      if (functionCalls.length === 0) return;

      // Process only the first function call (enforce one at a time)
      const fc = functionCalls[0];
      if (functionCalls.length > 1) {
        console.warn('Agent-CEO returned multiple function calls, only processing the first one');
      }

      const actionName = fc.name || '';
      const args = fc.args as { resources?: string[]; solution?: string } || {};

      // Handle serve action (deploying solution)
      if (actionName === 'deploy_solution') {
        const solutionName = args.solution || 'solution';
        console.log(`🚀 Deploying: ${solutionName}`);

        // Add deployment to timeline
        setTimeline(prev => [...prev, {
          id: `deploy-${Date.now()}`,
          timestamp: new Date(),
          text: `🚀 Deployed: ${solutionName}`,
        }]);

        // Trigger verification agent and wait for result
        const verificationSuccess = await onServe(solutionName);

        // Send function response based on verification result
        await withRetry(() => sendMessage([{
          functionResponse: {
            name: 'deploy_solution',
            response: verificationSuccess
              ? { success: true, message: `${solutionName} has been deployed and verified!` }
              : { success: false, error: `${solutionName} did not match any pending project goal. Please try again.` }
          }
        }]));
        return;
      }

      // Handle pass action - give up on current goal
      if (actionName === 'pass') {
        console.log('🏳️ Passing on current project goal');

        // Notify parent to mark the current goal as failed
        onPass();

        // Add pass to timeline
        setTimeline(prev => [...prev, {
          id: `pass-${Date.now()}`,
          timestamp: new Date(),
          text: '🏳️ Called pass on the project goal',
        }]);

        // Send function response confirming the pass
        await withRetry(() => sendMessage([{
          functionResponse: {
            name: 'pass',
            response: { success: true, message: 'Project goal has been abandoned.' }
          }
        }]));
        return;
      }

      // Handle agent actions
      const requestedResources = args.resources || [];
      const timelineId = `agent-${Date.now()}`;

      // Find the action
      const action = AGENT_ACTIONS.find(a => a.name === actionName);
      if (!action) {
        console.error(`Unknown action: ${actionName}`);
        await withRetry(() => sendMessage([{
          functionResponse: {
            name: actionName,
            response: { success: false, error: `Unknown action: ${actionName}` }
          }
        }]));
        return;
      }

      // Validate all requested resources exist in knowledge base (case/spacing/symbol insensitive)
      const validatedResources: string[] = [];
      const missingResources: string[] = [];
      for (const requestedName of requestedResources) {
        const found = findResourceInKnowledgeBase(requestedName, inventory);
        if (found) {
          // Use the actual inventory name (normalized match found)
          // Avoid adding duplicates to the validated list
          const normalizedFound = normalizeResourceName(found.name);
          if (!validatedResources.some(v => normalizeResourceName(v) === normalizedFound)) {
            validatedResources.push(found.name);
          }
        } else {
          missingResources.push(requestedName);
        }
      }

      // If any resources are missing, send an error response
      if (missingResources.length > 0) {
        console.error(`Resources not found in knowledge base: ${missingResources.join(', ')}`);
        await withRetry(() => sendMessage([{
          functionResponse: {
            name: actionName,
            response: {
              success: false,
              error: `Resources not found in knowledge base: ${missingResources.join(', ')}. Please only use resources that exist in the current knowledge base.`
            }
          }
        }]));
        return;
      }

      // Use validated resources (with actual inventory names) going forward
      const resources = validatedResources;

      // Add loading placeholder (include any pending text from model response)
      const pendingText = pendingTextRef.current;
      pendingTextRef.current = null; // Clear pending text

      const loadingEntry: TimelineEntry = {
        id: timelineId,
        timestamp: new Date(),
        text: pendingText || undefined,
        action: actionName,
        ingredients: resources,
        result: null,
      };
      setTimeline(prev => [...prev, loadingEntry]);
      setActiveAction(actionName);
      setActionTriggerCount(prev => prev + 1);
      setActiveIngredients(new Set(resources));

      try {
        // Call the Solution Architect Agent via the shared ref
        let newResource: Resource | null = null;

        if (executeCombinationRef.current) {
          newResource = await executeCombinationRef.current(action, resources);
        }

        if (!newResource) {
          // Fallback if architect agent unavailable
          newResource = {
            name: `${action.displayName}ed ${resources.join(' & ')}`,
            emoji: action.emoji,
          };
        }

        // Update timeline
        setTimeline(prev => prev.map(entry =>
          entry.id === timelineId
            ? { ...entry, result: newResource }
            : entry
        ));

        // Add to knowledge base (at the beginning for recently used items at top)
        // But skip if this resource already exists (duplicate check)
        setInventory(prev => {
          if (isDuplicateResource(newResource!.name, prev)) {
            console.log(`Skipping duplicate resource: ${newResource!.name}`);
            return prev;
          }
          return [newResource!, ...prev];
        });

        // Send function response back to Agent-CEO
        await withRetry(() => sendMessage([{
          functionResponse: {
            name: actionName,
            response: {
              success: true,
              result: newResource.name,
              emoji: newResource.emoji,
              inventory_updated: true
            }
          }
        }]));

      } catch (error) {
        console.error('Error handling agent action:', error);
        setTimeline(prev => prev.map(entry =>
          entry.id === timelineId
            ? { ...entry, result: { name: 'error', emoji: '❌' } }
            : entry
        ));

        // Send error response
        await withRetry(() => sendMessage([{
          functionResponse: {
            name: actionName,
            response: { success: false, error: String(error) }
          }
        }]));
      } finally {
        setActiveAction(null);
        setActiveIngredients(new Set());
      }
    };

    // Subscribe to function call events
    (client as any).on('approvedfunctioncalls', handleApprovedFunctionCalls);
    return () => {
      (client as any).off('approvedfunctioncalls', handleApprovedFunctionCalls);
    };
  }, [client, sendMessage, setTimeline, setActiveAction, setActionTriggerCount, setActiveIngredients, setInventory, executeCombinationRef, onServe, onPass, inventory]);

  // Expose sendMessage function via ref for external triggering
  useEffect(() => {
    sendMessageRef.current = async (message: string) => {
      await withRetry(() => sendMessage([{ text: message }]));
    };
    return () => {
      sendMessageRef.current = null;
    };
  }, [sendMessage, sendMessageRef]);

  // This component doesn't render anything - it just handles the Agent-CEO logic
  return null;
}

// ============================================================================
// Verification Agent Component (Layer 3)
// ============================================================================

interface VerificationAgentProps {
  orders: ProjectGoal[];
  inventory: Resource[];
  setOrders: React.Dispatch<React.SetStateAction<ProjectGoal[]>>;
  setTimeline: React.Dispatch<React.SetStateAction<TimelineEntry[]>>;
  verifyServedDishRef: React.MutableRefObject<((solutionName: string) => Promise<boolean>) | null>;
}

function VerificationAgent({
  orders,
  inventory,
  setOrders,
  setTimeline,
  verifyServedDishRef,
}: VerificationAgentProps) {
  const { generateContent, setConfig } = useGeminiAPIContext();

  // Use refs to always access the current values (avoids stale closure)
  const ordersRef = useRef(orders);
  const inventoryRef = useRef(inventory);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  useEffect(() => {
    inventoryRef.current = inventory;
  }, [inventory]);

  // Set config on mount
  useEffect(() => {
    setConfig({
      systemInstruction: VERIFICATION_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: VERIFICATION_RESPONSE_SCHEMA,
      thinkingConfig: {
        thinkingBudget: 0,
      },
    });
  }, [setConfig]);

  // Expose verification function via ref
  useEffect(() => {
    verifyServedDishRef.current = async (solutionName: string) => {
      // Use ref to get current orders (avoids stale closure)
      const currentOrders = ordersRef.current;

      // Find in_progress orders to check against
      const inProgressOrders = currentOrders.filter(o => o.status === 'in_progress');

      if (inProgressOrders.length === 0) {
        // No active order - return success without running verification
        setTimeline(prev => [...prev, {
          id: `verify-noorder-${Date.now()}`,
          type: 'text' as const,
          action: '',
          ingredients: [],
          result: null,
          text: `✅ Deployed "${solutionName}" (no active project goal)`,
          timestamp: new Date(),
        }]);
        return true; // Success, but no order to verify against
      }

      // Check each pending order for a match
      for (const order of inProgressOrders) {
        try {
          const prompt = `Project Goal: "${order.name}"\nDeployed solution: "${solutionName}"\n\nDoes this deployed solution match the project goal?`;

          const contents: Content[] = [
            { role: 'user', parts: [{ text: prompt }] }
          ];

          const response = await withRetry(() => generateContent(contents));
          const text = response?.text || '{}';
          const result: VerificationResult = JSON.parse(text);

          if (result.matches && result.confidence > 0.7) {
            // Look up the emoji from inventory for the served dish
            const servedResource = findResourceInKnowledgeBase(solutionName, inventoryRef.current);
            const servedEmoji = servedResource?.emoji || '✅';

            // Match found! Update order to completed with the served dish's emoji
            setOrders(prev => prev.map(o =>
              o.id === order.id
                ? { ...o, status: 'completed' as const, emoji: servedEmoji }
                : o
            ));

            // Add success to timeline
            setTimeline(prev => [...prev, {
              id: `verify-${Date.now()}`,
              type: 'text' as const,
              action: '',
              ingredients: [],
              result: null,
              text: `✅ Solution Verified!`,
              timestamp: new Date(),
            }]);

            return true; // Found a match, return success
          }
        } catch (error) {
          console.error('Error verifying solution:', error);
        }
      }

      // No match found - keep order in_progress so model can try again
      // Add failure to timeline
      setTimeline(prev => [...prev, {
        id: `verify-fail-${Date.now()}`,
        type: 'text' as const,
        action: '',
        ingredients: [],
        result: null,
        text: `❌ Verification Failed: "${solutionName}" doesn't match "${inProgressOrders[0].name}"`,
        timestamp: new Date(),
      }]);

      return false; // No match found, but order stays active
    };

    return () => {
      verifyServedDishRef.current = null;
    };
  }, [generateContent, setOrders, setTimeline, verifyServedDishRef]);

  // This component doesn't render anything
  return null;
}

// ============================================================================
// Nimbus IQ App Container (Shared State)
// ============================================================================

function NimbusIQAppContainer() {
  // Shared state lifted up to be accessible by both agents
  const [inventory, setInventory] = useState<Resource[]>(STARTING_RESOURCES);
  const [selectedIngredients, setSelectedIngredients] = useState<Set<string>>(
    new Set()
  );
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [actionTriggerCount, setActionTriggerCount] = useState(0);
  const [activeIngredients, setActiveIngredients] = useState<Set<string>>(new Set());
  const [orders, setOrders] = useState<ProjectGoal[]>(EXAMPLE_PROJECTS);

  // Overlay open states - start closed
  const [combinationAgentOpen, setCombinationAgentOpen] = useState(false);
  const [cookingAgentOpen, setCookingAgentOpen] = useState(false);
  const [verificationAgentOpen, setVerificationAgentOpen] = useState(false);

  // Agent state - track if the CEO agent is actively working
  const [isCooking, setIsCooking] = useState(false);

  // Ref to share the Solution Architect Agent's execute function
  const executeCombinationRef = useRef<((action: AgentAction, resources: string[]) => Promise<Resource | null>) | null>(null);

  // Ref to trigger CEO agent from project buttons
  const sendCookingMessageRef = useRef<((message: string) => void) | null>(null);

  // Ref to trigger verification agent
  const verifyServedDishRef = useRef<((solutionName: string) => Promise<boolean>) | null>(null);

  // Callback for "Architect with Gemini" button - also opens CEO Agent overlay (except on mobile)
  const handleCookWithGemini = useCallback((goalName: string) => {
    setIsCooking(true); // Set agent state immediately
    // Open CEO Agent and close others (only one agent window at a time)
    // Skip auto-opening on mobile to avoid obscuring the main UI
    const isMobile = window.innerWidth < 600;
    if (!isMobile) {
      setCookingAgentOpen(true);
      setCombinationAgentOpen(false);
      setVerificationAgentOpen(false);
    }
    if (sendCookingMessageRef.current) {
      sendCookingMessageRef.current(`Please architect a solution for: ${goalName}`);
    }
  }, []);

  // Verification callback - called when deploy_solution() is invoked, returns success/failure
  const handleVerifyServedDish = useCallback(async (solutionName: string): Promise<boolean> => {
    if (verifyServedDishRef.current) {
      const result = await verifyServedDishRef.current(solutionName);
      setIsCooking(false); // Clear agent state after verification
      return result;
    }
    setIsCooking(false);
    return false;
  }, []);

  // Callback for adding a new custom project goal
  const handleAddOrder = useCallback((goalName: string) => {
    const newGoal: ProjectGoal = {
      id: `goal-${Date.now()}`,
      name: goalName,
      emoji: '🎯', // Target emoji for new goals
      difficulty: 'standard',
      status: 'not_started',
    };
    // Deselect any in_progress or failed goals, then add the new one
    setOrders(prev => [
      ...prev.map(goal =>
        goal.status === 'in_progress' || goal.status === 'failed'
          ? { ...goal, status: goal.status === 'in_progress' ? 'not_started' as const : goal.status }
          : goal
      ),
      newGoal
    ]);
  }, []);

  // Callback for picking up a project goal (changes to in_progress)
  const handlePickUp = useCallback((goalId: string) => {
    setOrders(prev => prev.map(goal => {
      // The goal being picked up becomes in_progress
      if (goal.id === goalId) {
        return { ...goal, status: 'in_progress' as const };
      }
      // Any other in_progress goal gets reset to not_started
      if (goal.status === 'in_progress') {
        return { ...goal, status: 'not_started' as const };
      }
      return goal;
    }));
  }, []);

  // Callback for passing on a project goal (marks it as failed)
  const handlePass = useCallback(() => {
    setOrders(prev => prev.map(goal =>
      goal.status === 'in_progress'
        ? { ...goal, status: 'failed' as const, servedDish: 'Solution Abandoned' }
        : goal
    ));
  }, []);

  const [mindMapData, setMindMapData] = useState<MindMapData | null>(null);

  // Handle incoming Mind Map or Ingested data results from agents
  useEffect(() => {
    // Look for Mind Map resources in timeline or inventory
    const lastEntry = timeline[timeline.length - 1];
    if (lastEntry?.action === 'generate_mind_map' && lastEntry.result) {
      // Simulate/Generate mind map data structure
      // In a real app, the agent would return JSON that we parse here.
      // For now, we'll construct a mock map based on the active goal.
      setMindMapData({
        nodes: [
          { id: '1', label: 'Strategic Goal', type: 'goal' },
          { id: '2', label: 'Claim Data', type: 'data' },
          { id: '3', label: 'Agent X', type: 'agent' },
          { id: '4', label: 'Forensic Analysis', type: 'result' }
        ],
        links: [
          { source: '1', target: '2' },
          { source: '2', target: '3' },
          { source: '3', target: '4' }
        ]
      });
    }
  }, [timeline]);

  return (
    <div className="app-container">
      {/* Global Processing Progress Bar */}
      <AnimatePresence>
        {isCooking && (
          <motion.div 
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            className="global-progress-bar"
            style={{ originX: 0 }}
          />
        )}
      </AnimatePresence>

      {/* Sovereign OS Hero */}
      <div className="sovereign-hero">
        <div className="hero-content">
          <div className="sovereign-tag">NIMBUS SOVEREIGN OS v6.1</div>
          <h1 className="hero-title">Deploy Intelligence. Not Tools.</h1>
          <p className="hero-mission">Architecting commercial roofing outcomes with the McKinney Swarm.</p>
        </div>
        <div className="system-metrics">
          {isCooking && (
            <div className="system-thinking">
              <LoadingSpinner size={16} color="#fbbf24" />
              <span>SWARM REASONING</span>
            </div>
          )}
          <div className="metric">
            <span className="metric-label">SWARM DEPTH</span>
            <span className="metric-value">128 AGENTS</span>
          </div>
          <div className="metric">
            <span className="metric-label">RAG LATENCY</span>
            <span className="metric-value">18ms</span>
          </div>
        </div>
      </div>

      {/* Forensic Lab Layer */}
      <ForensicLab isProcessing={isCooking} onIngest={(text) => {
        setIsCooking(true);
        if (sendCookingMessageRef.current) {
          sendCookingMessageRef.current(`Ingest and analyze this claim document:\n\n${text}`);
        }
      }} />

      {/* Mind Map Visualization Section */}
      <AnimatePresence>
        {mindMapData && (
          <motion.section 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="kitchen-section mindmap-section"
          >
            <div className="section-header">
              <div className="section-header-text">
                <h2 className="section-title">Evidence Lineage Graph</h2>
                <p className="section-subtitle">Visual reasoning map generated by swarm</p>
              </div>
              <button onClick={() => setMindMapData(null)} className="close-btn">
                <X size={16} />
              </button>
            </div>
            <SovereignMindMap data={mindMapData} />
          </motion.section>
        )}
      </AnimatePresence>

      {/* Solution Architect Agent (Layer 1) - for manual solution mapping */}
      <GeminiAPIProvider>
        <SolutionArchitectAgent
          inventory={inventory}
          setInventory={setInventory}
          timeline={timeline}
          setTimeline={setTimeline}
          selectedIngredients={selectedIngredients}
          setSelectedIngredients={setSelectedIngredients}
          activeAction={activeAction}
          setActiveAction={setActiveAction}
          actionTriggerCount={actionTriggerCount}
          activeIngredients={activeIngredients}
          setActiveIngredients={setActiveIngredients}
          onExecuteActionRef={executeCombinationRef}
          orders={orders}
          onCookWithGemini={handleCookWithGemini}
          onPickUp={handlePickUp}
          onAddOrder={handleAddOrder}
          onServe={handleVerifyServedDish}
          onOpenCombinationAgent={() => {
            setCombinationAgentOpen(true);
            setCookingAgentOpen(false);
            setVerificationAgentOpen(false);
          }}
          onOpenCookingAgent={() => {
            setCookingAgentOpen(true);
            setCombinationAgentOpen(false);
            setVerificationAgentOpen(false);
          }}
          onOpenVerificationAgent={() => {
            setVerificationAgentOpen(true);
            setCombinationAgentOpen(false);
            setCookingAgentOpen(false);
          }}
          isCooking={isCooking}
          isCookingAgentOpen={cookingAgentOpen}
          isAlchemyAgentOpen={combinationAgentOpen}
          isJudgeAgentOpen={verificationAgentOpen}
        />
        <GeminiDebug
          agentName="Solution Architect"
          isOpen={combinationAgentOpen}
          onClose={() => setCombinationAgentOpen(false)}
          welcomeMessage="I am the Solution Architect. I map resources to capabilities to create advanced AI solutions. Select a resource and a capability to see me work!"
          placeholder="Ask about resource integrations..."
          showApprovalSelector={false}
        />
      </GeminiAPIProvider>

      {/* Agent-CEO (Layer 2) - for automated orchestration via debug console */}
      <GeminiAPIProvider>
        <AgentCEO
          inventory={inventory}
          setInventory={setInventory}
          setTimeline={setTimeline}
          setActiveAction={setActiveAction}
          setActionTriggerCount={setActionTriggerCount}
          setActiveIngredients={setActiveIngredients}
          executeCombinationRef={executeCombinationRef}
          sendMessageRef={sendCookingMessageRef}
          onServe={handleVerifyServedDish}
          onPass={handlePass}
        />
        <GeminiDebug
          agentName="Agent-CEO"
          isOpen={cookingAgentOpen}
          onClose={() => setCookingAgentOpen(false)}
          welcomeMessage="I am the Agent-CEO. I orchestrate specialized Agent-X capabilities to achieve your project goals. Click 'Architect Solution' to start, or type a goal!"
          placeholder="Describe a project goal..."
          initialAutoApprove={true}
          showApprovalSelector={true}
        />
      </GeminiAPIProvider>

      {/* Verification Agent (Layer 3) - for checking deployed solutions */}
      <GeminiAPIProvider>
        <VerificationAgent
          orders={orders}
          inventory={inventory}
          setOrders={setOrders}
          setTimeline={setTimeline}
          verifyServedDishRef={verifyServedDishRef}
        />
        <GeminiDebug
          agentName="Verification Agent"
          isOpen={verificationAgentOpen}
          onClose={() => setVerificationAgentOpen(false)}
          welcomeMessage="I verify if deployed solutions match the project goals. I'm triggered automatically when a solution is deployed."
          placeholder="Ask about solution verification..."
          showApprovalSelector={false}
        />
      </GeminiAPIProvider>

      {/* Attribution Footer */}
      <footer className="attribution-footer">
        Nimbus IQ AI Solutions Lab | Powered by Gemini
      </footer>
    </div>
  );
}

// ============================================================================
// App Component
// ============================================================================

function App() {
  return <NimbusIQAppContainer />;
}

export default App;
