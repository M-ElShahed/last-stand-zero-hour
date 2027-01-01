import React from 'react';
import { cfIconUrl, splitCfIcons } from './icons';

/** A label whose symbols are shown as Crownfall's own drawings. */
export const CfText: React.FC<{ children: string }> = ({ children }) => (
  <>
    {splitCfIcons(children).map((part, i) =>
      typeof part === 'string' ? part : <img key={i} className="cf-icon" src={cfIconUrl(part.icon)} alt="" draggable={false} />
    )}
  </>
);
