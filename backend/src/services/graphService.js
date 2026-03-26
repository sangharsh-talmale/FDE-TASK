const path = require('path');
const { readFolder } = require("../utils/loadData");

// Helper to normalize SAP IDs (strips leading zeros)
const cleanId = (id) => (id ? String(id).replace(/(^|-)0+/g, '$1') : null);

class O2CGraph {
  constructor() {
    this.nodes = {};
    this.edges = {};
  }

  addNode(id, type, data) {
    id = cleanId(id);
    if (!id) return;
    this.nodes[id] = { id, type, data };
  }

  addEdge(from, to, relation) {
    const f = cleanId(from);
    const t = cleanId(to);
    if (!f || !t) return;

    if (!this.edges[f]) this.edges[f] = [];
    if (!this.edges[f].some(e => e.to === t && e.relation === relation)) {
      this.edges[f].push({ to: t, relation });
    }
  }

  async build() {
    // Reset graph state before building to prevent duplication or stale data
    this.nodes = {};
    this.edges = {};

    const basePath = path.join(__dirname, "../../../data/sap-o2c-data");
    
    const [cust, inv, items, orders, deliv, prod, pay] = await Promise.all([
      readFolder(`${basePath}/business_partners`),
      readFolder(`${basePath}/billing_document_headers`),
      readFolder(`${basePath}/billing_document_items`),
      readFolder(`${basePath}/sales_order_headers`),
      readFolder(`${basePath}/outbound_delivery_headers`),
      readFolder(`${basePath}/products`),
      readFolder(`${basePath}/payments_accounts_receivable`)
    ]);

    // Products & Customers
    prod.forEach(p => this.addNode(`product-${p.product}`, "product", p));
    cust.forEach(c => this.addNode(`customer-${c.businessPartner}`, "customer", c));

    // Sales Orders -> Link to Customer
    orders.forEach(o => {
      const oId = `order-${o.salesOrder}`;
      this.addNode(oId, "order", o);
      if (o.soldToParty) this.addEdge(`customer-${o.soldToParty}`, oId, "HAS_ORDER");
    });

    // Deliveries -> Link to Order
    deliv.forEach(d => {
      const dId = `delivery-${d.deliveryDocument}`;
      this.addNode(dId, "delivery", d);
      if (d.referenceSDDocument) {
        this.addEdge(`order-${d.referenceSDDocument}`, dId, "HAS_DELIVERY");
      }
    });

    // Invoices -> Link to Customer
    inv.forEach(i => {
      const iId = `invoice-${i.billingDocument}`;
      this.addNode(iId, "invoice", i);
      if (i.soldToParty) this.addEdge(`customer-${i.soldToParty}`, iId, "HAS_INVOICE");
    });

    // Items -> Link to Invoice & Product & Delivery
    items.forEach(it => {
      const itId = `item-${it.billingDocument}-${it.billingDocumentItem}`;
      this.addNode(itId, "item", it);
      this.addEdge(`invoice-${it.billingDocument}`, itId, "HAS_ITEM");
      if (it.material) this.addEdge(`invoice-${it.billingDocument}`, `product-${it.material}`, "ASSOCIATED_WITH");
      // Link Delivery to Invoice via Item Reference
      if (it.referenceSDDocument) {
        this.addEdge(`delivery-${it.referenceSDDocument}`, `invoice-${it.billingDocument}`, "GENERATED_INVOICE");
      }
    });

    // Payments -> Link from Invoice
    pay.forEach(p => {
      const pId = `payment-${p.accountingDocument}`;
      this.addNode(pId, "payment", p);
      // SAP Payment IDs usually match the Billing/Accounting Doc ID
      this.addEdge(`invoice-${p.accountingDocument}`, pId, "HAS_PAYMENT");
    });

    return this.getSnapshot();
  }

  getSnapshot() {
    return { 
      nodes: this.nodes, 
      edges: this.edges,
      analytics: this.analyzeGraph() 
    };
  }

  analyzeGraph() {
    const stats = {
      counts: {},
      topProducts: [],
      topCustomers: [],
      averageLeadTimes: {
        orderToDelivery: 0,
        deliveryToInvoice: 0
      },
      incompleteFlows: {
        ordersWithoutDelivery: [],
        deliveriesWithoutInvoice: [],
        invoicesWithoutPayment: []
      }
    };

    // Count types
    Object.values(this.nodes).forEach(n => {
      stats.counts[n.type] = (stats.counts[n.type] || 0) + 1;
    });

    // Analytics: Product Usage, Revenue & Cycle Times
    const productUsage = {};
    const customerRevenue = {};
    const leadTimesOD = [];

    this.edges = this.edges || {};

    Object.entries(this.edges).forEach(([fromId, links]) => {
      const fromNode = this.nodes[fromId];
      if (!fromNode) return;

      links.forEach(edge => {
        const toNode = this.nodes[edge.to];
        if (!toNode) return;

        if (edge.relation === "HAS_PRODUCT") {
          productUsage[edge.to] = (productUsage[edge.to] || 0) + 1;
        }

        if (edge.relation === "HAS_ORDER" && fromNode.type === 'customer') {
          const val = parseFloat(toNode.data.totalNetAmount || toNode.data.netAmount || toNode.data.netwr || 0);
          customerRevenue[fromId] = (customerRevenue[fromId] || 0) + val;
        }

        if (edge.relation === "HAS_DELIVERY" && fromNode.type === 'order') {
          const d1 = new Date(fromNode.data.creationDate || fromNode.data.erdat);
          const d2 = new Date(toNode.data.creationDate || toNode.data.erdat || toNode.data.erdat_vl);
          if (!isNaN(d1) && !isNaN(d2)) leadTimesOD.push((d2 - d1) / (1000 * 60 * 60 * 24));
        }
      });
    });

    stats.topProducts = Object.entries(productUsage)
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);

    stats.topCustomers = Object.entries(customerRevenue)
      .map(([id, revenue]) => ({ id, revenue: parseFloat(revenue.toFixed(2)) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    if (leadTimesOD.length > 0) {
      stats.averageLeadTimes.orderToDelivery = parseFloat((leadTimesOD.reduce((a, b) => a + b, 0) / leadTimesOD.length).toFixed(2));
    }

    // Analytics: Broken Flows
    Object.values(this.nodes).forEach(node => {
      const hasEdges = this.edges[node.id] && this.edges[node.id].length > 0;
      if (node.type === 'order' && !hasEdges) stats.incompleteFlows.ordersWithoutDelivery.push(node.id);
      if (node.type === 'delivery' && !hasEdges) stats.incompleteFlows.deliveriesWithoutInvoice.push(node.id);
      if (node.type === 'invoice' && !hasEdges) stats.incompleteFlows.invoicesWithoutPayment.push(node.id);
    });

    return stats;
  }

  traceLifecycle(userInput) {
    const idMatch = userInput.match(/\d+/);
    const result = {
      customer: null,
      order: null,
      delivery: null,
      invoice: null,
      payment: null,
      status: "Incomplete flow"
    };
    
    const queryLower = userInput.toLowerCase();

    // Handle generic analytics requests in fallback
    if (queryLower.includes("top") || queryLower.includes("highest") || queryLower.includes("most")) {
      const stats = this.analyzeGraph();
      const limit = idMatch ? Math.min(parseInt(idMatch[0]), 20) : 5;
      return { ...result, status: `Top ${limit} Products Summary`, data: stats.topProducts.slice(0, limit) };
    }

    if (queryLower.includes("broken") || queryLower.includes("incomplete")) {
      const stats = this.analyzeGraph();
      return { ...result, status: "Broken Flows Report", data: stats.incompleteFlows };
    }

    // Handle "Show all [type] for [id]" requests
    const listMatches = queryLower.match(/(?:show|list|get|find)\s+(?:all\s+)?(invoices?|orders?|deliveries?|payments?|billing documents?|materials?|products?|partners?)/);
    if (listMatches && idMatch) {
      const typeMap = {
        'billing document': 'invoice',
        'billing': 'invoice',
        'bill': 'invoice',
        'partner': 'customer',
        'material': 'product'
      };
      let targetType = listMatches[1].toLowerCase().replace(/s$/, ''); // singularize
      targetType = typeMap[targetType] || targetType;

      const rawId = idMatch[0];
      const searchId = cleanId(rawId);
      const entityId = Object.keys(this.nodes).find(key => key.includes(searchId));
      
      if (entityId) {
        const relatedDocs = (this.edges[entityId] || [])
          .filter(edge => this.nodes[edge.to] && this.nodes[edge.to].type === targetType)
          .map(edge => ({ id: edge.to, ...this.nodes[edge.to].data }));
        return { ...result, status: `All ${targetType}s for ${rawId}`, data: relatedDocs };
      }
    }

    if (!idMatch) return { ...result, status: "No numeric ID found in query" };

    const rawId = idMatch[0];
    const searchId = cleanId(rawId);

    // Prioritize exact type matches to avoid ID collisions
    const prefixes = ['order-', 'delivery-', 'invoice-', 'payment-', 'customer-', 'product-'];
    let nodeId = prefixes.map(p => p + searchId).find(id => this.nodes[id]);
    
    if (!nodeId) {
      nodeId = Object.keys(this.nodes).find(key => key.includes(searchId));
    }

    if (!nodeId) return { ...result, status: `ID ${rawId} not found in dataset` };

    let current = nodeId;
    const visited = new Set();

    // Initial node identification
    const startNode = this.nodes[nodeId];
    
    // Contextual back-filling (e.g., if we start at an Order, find the Customer)
    if (startNode.type === 'order' && startNode.data.soldToParty) {
      const customerNodeId = cleanId(`customer-${startNode.data.soldToParty}`);
      const customerNode = this.nodes[customerNodeId];
      result.customer = customerNode ? { id: customerNode.id, ...customerNode.data } : null;
    }

    // Forward traversal of the document chain
    while (current && !visited.has(current)) {
      visited.add(current);
      const node = this.nodes[current];
      
      // Map node type to result keys
      if (result.hasOwnProperty(node.type)) {
        result[node.type] = { id: node.id, ...node.data };
      }

      const nextEdges = this.edges[current];
      if (nextEdges && nextEdges.length > 0) {
        current = nextEdges[0].to;
      } else {
        current = null;
      }
    }

    if (result.payment) {
      result.status = "Complete flow";
    }

    return result;
  }
}

module.exports = new O2CGraph();
