import React from 'react';
import { ConceptBlock, MnemonicBlock, ShortcutBlock, StepsBlock } from './blocks/TextBlocks';
import { CodeBlock, FlowBlock, TableBlock, TimelineBlock } from './blocks/StructuredBlocks';
import { FormulaBlock, ImageBlock, RuleBlock, WordsBlock } from './blocks/RichBlocks';
import type { ExplanationBlock, LangMode, UiLangMode } from '@/types/quizV4';

export interface BlockRendererProps {
  block: ExplanationBlock;
  uiLang: UiLangMode;
  langMode: LangMode;
  accentColor: string;
}

/**
 * Polymorphic switch-case router for all 12 v4 explanation blocks.
 * Unknown future block types safely return `null` so older clients never crash.
 */
export const BlockRenderer: React.FC<BlockRendererProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  if (!block || typeof block !== 'object' || typeof block.type !== 'string') {
    return null;
  }

  switch (block.type) {
    case 'concept':
      return <ConceptBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'shortcut':
      return <ShortcutBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'mnemonic':
      return <MnemonicBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'steps':
      return <StepsBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'timeline':
      return <TimelineBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'flow':
      return <FlowBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'table':
      return <TableBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'code':
      return <CodeBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'formula':
      return <FormulaBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'rule':
      return <RuleBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'words':
      return <WordsBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    case 'image':
      return <ImageBlock block={block} uiLang={uiLang} langMode={langMode} accentColor={accentColor} />;
    default:
      // Unknown future block type: safely ignored
      return null;
  }
};
