import React, { useEffect, useRef } from 'react';

interface VoiceBlobVisualizerProps {
    userAnalyser: AnalyserNode | null;
    aiAnalyser: AnalyserNode | null;
    agentState: 'idle' | 'listening' | 'speaking';
    connectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected';
    isMuted: boolean;
}

export const VoiceBlobVisualizer: React.FC<VoiceBlobVisualizerProps> = ({
    userAnalyser,
    aiAnalyser,
    agentState,
    connectionState,
    isMuted
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const animationRef = useRef<number>(0);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Pre-allocate frequency buffer once outside rAF (zero per-frame GC churn, Perf #18)
        let dataArray = new Uint8Array(128);
        let angle = 0;
        const baseRadius = 60;
        const numPoints = 96;
        let isDocHidden = typeof document !== 'undefined' ? document.hidden : false;

        const animate = () => {
            if (isDocHidden) {
                animationRef.current = 0;
                return;
            }
            animationRef.current = requestAnimationFrame(animate);

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            const centerX = canvas.width / 2;
            const centerY = canvas.height / 2;

            let activeAnalyser: AnalyserNode | null = null;
            let color = 'rgba(16, 185, 129, 0.45)';
            let shadowColor = 'rgba(16, 185, 129, 0.75)';

            if (connectionState !== 'connected' && connectionState !== 'connecting') {
                activeAnalyser = userAnalyser;
                color = 'rgba(120, 113, 108, 0.25)';
                shadowColor = 'rgba(120, 113, 108, 0.5)';
            } else if (connectionState === 'connected') {
                if (agentState === 'speaking') {
                    activeAnalyser = aiAnalyser;
                    color = 'rgba(99, 102, 241, 0.52)';
                    shadowColor = 'rgba(99, 102, 241, 0.85)';
                } else {
                    activeAnalyser = isMuted ? null : userAnalyser;
                    if (isMuted) {
                        color = 'rgba(239, 68, 68, 0.3)';
                        shadowColor = 'rgba(239, 68, 68, 0.6)';
                    }
                }
            } else if (connectionState === 'connecting') {
                color = 'rgba(245, 158, 11, 0.45)';
                shadowColor = 'rgba(245, 158, 11, 0.75)';
            }

            let activeBinCount = 0;
            if (activeAnalyser) {
                activeBinCount = activeAnalyser.frequencyBinCount;
                if (dataArray.length < activeBinCount) {
                    dataArray = new Uint8Array(activeBinCount);
                }
                activeAnalyser.getByteFrequencyData(dataArray.subarray(0, activeBinCount));
            }

            ctx.save();
            ctx.translate(centerX, centerY);

            angle += agentState === 'speaking' ? 0.02 : 0.005;
            ctx.rotate(angle);

            ctx.beginPath();

            for (let i = 0; i < numPoints; i++) {
                const theta = (i / numPoints) * Math.PI * 2;

                let displacement = 0;
                if (activeBinCount > 0) {
                    const freqIndex = Math.floor((i / numPoints) * (activeBinCount / 2));
                    const value = dataArray[freqIndex] || 0;
                    displacement = (value / 255) * 38;
                }

                const noise1 = Math.sin(theta * 3 + angle * 2) * 5;
                const noise2 = Math.cos(theta * 5 - angle) * 3;
                const r = baseRadius + displacement + noise1 + noise2;

                const x = Math.cos(theta) * r;
                const y = Math.sin(theta) * r;

                if (i === 0) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            }
            ctx.closePath();

            ctx.fillStyle = color;
            ctx.shadowBlur = 28;
            ctx.shadowColor = shadowColor;
            ctx.fill();

            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
            ctx.stroke();

            ctx.restore();
        };

        const handleVisibility = () => {
            isDocHidden = document.hidden;
            if (!isDocHidden && animationRef.current === 0) {
                animationRef.current = requestAnimationFrame(animate);
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        animate();

        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            if (animationRef.current) cancelAnimationFrame(animationRef.current);
        };
    }, [userAnalyser, aiAnalyser, agentState, connectionState, isMuted]);

    return (
        <canvas
            ref={canvasRef}
            width={300}
            height={300}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-75 mix-blend-screen"
        />
    );
};
