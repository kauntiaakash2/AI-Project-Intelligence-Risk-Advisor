// Adapted from the Spell UI Signature component. It draws saved letter outlines, so the page loads no font file.
import { useId } from "react";
import { motion, useReducedMotion } from "motion/react";

const variants = {
  hidden: { pathLength: 0, opacity: 0 },
  visible: { pathLength: 1, opacity: 1 },
};

export default function Signature({ text, viewBox, paths, color = "currentColor", duration = 1.5 }) {
  const reduced = useReducedMotion();
  const maskId = useId();
  const [x, y, width, height] = viewBox.split(" ");
  const strokes = (props) =>
    paths.map((d, index) => (
      <motion.path
        key={index}
        d={d}
        fill="none"
        strokeLinejoin="round"
        variants={variants}
        transition={{
          pathLength: { delay: index * 0.2, duration, ease: "easeInOut" },
          opacity: { delay: index * 0.2 + 0.01, duration: 0.01 },
        }}
        {...props}
      />
    ));

  return (
    <motion.svg
      className="signature"
      viewBox={viewBox}
      fill="none"
      role="img"
      aria-label={text}
      initial={reduced ? false : "hidden"}
      animate={reduced ? "visible" : undefined}
      whileInView="visible"
      viewport={{ once: true, amount: 0.6 }}
    >
      <mask id={maskId} maskUnits="userSpaceOnUse" x={x} y={y} width={width} height={height}>
        {strokes({ stroke: "white", strokeWidth: 22, strokeLinecap: "round" })}
      </mask>
      {strokes({ stroke: color, strokeWidth: 1 })}
      <g mask={`url(#${maskId})`}>
        {paths.map((d, index) => (
          <path key={index} d={d} fill={color} />
        ))}
      </g>
    </motion.svg>
  );
}
