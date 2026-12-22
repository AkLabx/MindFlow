import React from 'react';
import { MindyAvatar } from './MindyAvatar';
import type { CrewAvatar3DProps } from './CrewAvatar3D';

/**
 * Compatibility wrapper forwarding to the centralized `<MindyAvatar variant="3d" />`.
 * Keeps `three` out of non-AI route chunks while ensuring zero flash during hydration.
 */
export const CrewAvatarStage: React.FC<CrewAvatar3DProps> = (props) => (
  <MindyAvatar {...props} variant="3d" />
);

export default CrewAvatarStage;
