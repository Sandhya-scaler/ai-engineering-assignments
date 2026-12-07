import { tool } from "langchain";
import * as z from "zod";
import { log } from "./requestContext.js";

// ---------------------------------------------------------------------------
// Starter dataset: the only source of official university information.
// ---------------------------------------------------------------------------
const universityInformation = [
  { topic: "attendance", information: "Students must maintain a minimum attendance of 75%." },
  { topic: "examination", information: "End-term examinations begin on December 15." },
  { topic: "fees", information: "The semester fee payment deadline is December 5." },
  { topic: "library", information: "The library is open from 8 AM to 10 PM." },
  { topic: "assignments", information: "Late submissions carry a penalty of 10% per day." },
  { topic: "scholarship", information: "Students with a CGPA above 9 are eligible to apply for a merit scholarship." }
];

export const AVAILABLE_TOPICS = universityInformation.map((entry) => entry.topic);

// Common alternative wordings mapped to a dataset topic. Plural/singular
// variants not listed here are handled by the generic fallback below.
const TOPIC_SYNONYMS = {
  exam: "examination",
  exams: "examination",
  examinations: "examination",
  "end term": "examination",
  "end term exam": "examination",
  "end term exams": "examination",
  "end term examination": "examination",
  "end term examinations": "examination",
  fee: "fees",
  "fee payment": "fees",
  "semester fee": "fees",
  "semester fees": "fees",
  "fee deadline": "fees",
  assignment: "assignments",
  "late submission": "assignments",
  "late submissions": "assignments",
  scholarships: "scholarship",
  "merit scholarship": "scholarship",
  "library hours": "library",
  "library timings": "library",
  libraries: "library",
  "attendance requirement": "attendance",
};

/** Lowercases, turns punctuation/hyphens into spaces and collapses whitespace. */
const normalize = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9%\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function resolveTopic(rawTopic) {
  const topic = normalize(rawTopic);
  if (!topic) return null;
  if (AVAILABLE_TOPICS.includes(topic)) return topic;
  if (TOPIC_SYNONYMS[topic]) return TOPIC_SYNONYMS[topic];
  // Generic singular/plural fallback: "librarys" -> "library", "attendances" -> "attendance".
  const singular = topic.endsWith("s") ? topic.slice(0, -1) : null;
  if (singular && AVAILABLE_TOPICS.includes(singular)) return singular;
  if (AVAILABLE_TOPICS.includes(`${topic}s`)) return `${topic}s`;
  return null;
}

/**
 * Looks up official information for one topic.
 * @returns {{ found: boolean, topic: string|null, message: string }}
 */
export function lookupUniversityInformation(topic) {
  const resolved = resolveTopic(topic);
  if (!resolved) {
    return {
      found: false,
      topic: null,
      message:
        `NOT FOUND: No official university information is available for "${String(topic).trim()}". ` +
        `Available topics are: ${AVAILABLE_TOPICS.join(", ")}.`,
    };
  }
  const entry = universityInformation.find((item) => item.topic === resolved);
  return { found: true, topic: resolved, message: `OFFICIAL POLICY (${resolved}): ${entry.information}` };
}

// ---------------------------------------------------------------------------
// LangChain tool wrapper
// ---------------------------------------------------------------------------
export const getUniversityInformationTool = tool(
  async ({ topic }) => {
    const result = lookupUniversityInformation(topic);
    log(
      `TOOL EXECUTED -> get_university_information | topic: ${JSON.stringify(topic)} | ` +
        (result.found ? `MATCH: "${result.topic}"` : "NO MATCH")
    );
    return result.message;
  },
  {
    name: "get_university_information",
    description:
      "Retrieves the official university policy for ONE topic from the university's information database. " +
      `Available topics: ${AVAILABLE_TOPICS.join(", ")}. ` +
      "Call it once per topic; for a question about several topics, call it once for each. " +
      "Returns the official policy text, or a NOT FOUND message if the university has no information on that topic.",
    schema: z.object({
      topic: z
        .string()
        .min(1)
        .describe(
          `The single policy topic to look up, e.g. one of: ${AVAILABLE_TOPICS.join(", ")}. ` +
            "For other subjects (e.g. hostel, wifi, transport) pass a short topic name; the tool will report that no information exists."
        ),
    }),
  }
);
