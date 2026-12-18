import React from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';

export type RevealDirection = 'left' | 'right' | 'up';

interface ScrollRevealCardProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'whileInView' | 'viewport' | 'transition'> {
  children: React.ReactNode;
  direction?: RevealDirection;
  delay?: number;
  distance?: number;
  duration?: number;
  amount?: number | 'some' | 'all';
  rootRef?: React.RefObject<Element | null>;
  className?: string;
}

const ARCHITECTURAL_EASE = [0.22, 1, 0.36, 1] as const;

export const ScrollRevealCard: React.FC<ScrollRevealCardProps> = ({
  children,
  direction = 'left',
  delay = 0,
  distance = 52,
  duration = 0.65,
  amount = 0.12,
  rootRef,
  className = '',
  ...rest
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return (
      <div className={className}>
        {children}
      </div>
    );
  }

  const initialX =
    direction === 'left' ? -distance : direction === 'right' ? distance : 0;
  const initialY = direction === 'up' ? 28 : 16;
  const initialRotate =
    direction === 'left' ? -0.8 : direction === 'right' ? 0.8 : 0;

  return (
    <motion.div
      initial={{
        opacity: 0,
        x: initialX,
        y: initialY,
        scale: 0.965,
        rotate: initialRotate,
      }}
      whileInView={{
        opacity: 1,
        x: 0,
        y: 0,
        scale: 1,
        rotate: 0,
      }}
      viewport={{
        once: true,
        amount,
        ...(rootRef ? { root: rootRef } : {}),
      }}
      transition={{
        duration,
        delay,
        ease: ARCHITECTURAL_EASE,
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
};
