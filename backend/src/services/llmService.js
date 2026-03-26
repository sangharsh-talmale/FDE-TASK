const { GoogleGenerativeAI } = require("@google/generative-ai");

class LLMService {
  constructor() {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_GENAI_API_KEY);
    this.model = genAI.getGenerativeModel({ model: "gemini-3-flash-preview" });
  }

  async queryGraph(prompt, graphData) {
    if (!graphData || Object.keys(graphData.nodes).length === 0) {
      return "The business process graph is currently empty. Please check the backend logs to ensure data files are being loaded correctly.";
    }

    const analytics = graphData.analytics || {};
    
    // Find if any specific IDs are mentioned in the prompt to provide targeted context
    const idMatch = prompt.match(/\d+/);
    const relevantNodes = idMatch ? 
      Object.values(graphData.nodes).filter(n => n.id.includes(idMatch[0])) : 
      [];

    const nodeSample = [...relevantNodes, ...Object.values(graphData.nodes).slice(0, 100)].slice(0, 150);

    const systemContext = `
      You are a world-class SAP O2C Analyst. Your task is to analyze a business process graph and answer queries.
      
      GRAPH SCHEMA & PROCESS FLOW:
      - Customer PLACED HAS_ORDER -> Sales Order
      - Sales Order FULFILLED BY HAS_DELIVERY -> Outbound Delivery
      - Outbound Delivery BILLED IN HAS_INVOICE -> Billing Document (Invoice)
      - Billing Document CLEARED BY HAS_PAYMENT -> Accounting Document (Payment)
      - Billing Document CONTAINS HAS_ITEM -> Line Item REFERENCES HAS_PRODUCT -> Product

      DATA CONTEXT:
      - Global Counts: ${JSON.stringify(analytics.counts)}
      - Top Products: ${JSON.stringify(analytics.topProducts)}
      - Top Customers (by Revenue): ${JSON.stringify(analytics.topCustomers)}
      - Average Cycle Times (Days): ${JSON.stringify(analytics.averageLeadTimes)}
      - Broken Flows: Order(no deliv): ${analytics.incompleteFlows?.ordersWithoutDelivery?.length || 0}, Deliv(no inv): ${analytics.incompleteFlows?.deliveriesWithoutInvoice?.length || 0}, Inv(no pay): ${analytics.incompleteFlows?.invoicesWithoutPayment?.length || 0}
      - Nodes (Sample): ${JSON.stringify(nodeSample)}
      - Relationships (Sample): ${JSON.stringify(Object.entries(graphData.edges || {}).slice(0, 30))}

      INSTRUCTIONS:
      - Prioritize the pre-calculated 'Global Stats' and 'Analytics' for aggregation or performance queries.
      - For "Broken" flows, explain the impact (e.g., "There are X unbilled deliveries representing potential revenue delay").
      - Trace the document flow for specific IDs by looking at the relationships.
      - CRITICAL: If the query asks to "show", "list", or "find" multiple documents (e.g., "show invoices for customer X"), you MUST return a list of those documents in the 'data' array and set all individual lifecycle fields (customer, order, delivery, invoice, payment) to null.
      - Return ONLY a valid JSON object.
      - For each found document (customer, order, etc.), return an object containing its 'id' and all other metadata fields provided in the graph data.
      - Do not include markdown formatting, backticks, or any conversational text.
      - Status: Use "Complete flow", "Incomplete flow", "Analytics Result", or "Document List".
      - If answering an aggregation or a list request, put the list in a "data" property.

      REQUIRED JSON FORMAT:
      {
        "customer": { "id": "...", "name": "...", "data": { ... } } or null,
        "order": { "id": "...", "date": "...", "value": "...", "data": { ... } } or null,
        "delivery": { "id": "...", "date": "...", "data": { ... } } or null,
        "invoice": { "id": "...", "amount": "...", "data": { ... } } or null,
        "payment": { "id": "...", "clearDate": "...", "data": { ... } } or null,
        "status": "String description",
        "data": [] (optional list for top products or broken flows)
      }
    `;

    try {
      const result = await this.model.generateContent([systemContext, prompt]);
      const response = await result.response;
      const text = response.text();

      // Clean potential markdown formatting if the LLM includes it
      const cleaned = text.replace(/```json|```/g, "").trim();
      return JSON.parse(cleaned);
    } catch (e) {
      console.error("LLM Service Error:", e.message);
      return { error: "Failed to parse LLM response", raw: text };
    }
  }
}
module.exports = new LLMService();