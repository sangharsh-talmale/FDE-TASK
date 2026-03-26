import React, { useEffect, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import axios from 'axios';

const GraphView = () => {
  const [data, setData] = useState({ nodes: [], links: [] });

  useEffect(() => {
    const fetchGraph = async () => {
      try {
        const response = await axios.get('/api/graph');
        const raw = response.data;

        if (!raw || !raw.nodes) {
          console.error("Graph data format is invalid:", raw);
          return;
        }

        // Transform the backend's nodes object into an array for the graph
        const nodes = Object.values(raw.nodes).map(n => ({
          id: n.id,
          name: `${n.type.toUpperCase()}: ${n.id}`,
          val: n.type === 'order' ? 10 : 5, // Make order nodes slightly larger
          color: getNodeColor(n.type)
        }));

        // Create a set of existing node IDs to validate links
        const existingNodeIds = new Set(nodes.map(n => n.id));

        // Transform the adjacency list (edges object) into a links array
        const links = [];
        Object.entries(raw.edges).forEach(([source, targetList]) => {
          targetList.forEach(edge => {
            // Only add links where both source and target nodes exist to prevent D3 errors
            if (existingNodeIds.has(source) && existingNodeIds.has(edge.to)) {
              links.push({
                source,
                target: edge.to,
                label: edge.relation
              });
            }
          });
        });

        setData({ nodes, links });
      } catch (error) {
        console.error("Error fetching graph data:", error);
      }
    };

    fetchGraph();
  }, []);

  const getNodeColor = (type) => {
    const colors = {
      customer: '#FF4D4D',
      order: '#FFA500',
      delivery: '#FFD700',
      invoice: '#4CAF50',
      payment: '#2196F3',
      product: '#9C27B0',
      item: '#795548'
    };
    return colors[type] || '#CCCCCC';
  };

  return (
    <div style={{ height: '600px', background: '#F0F2F5', borderRadius: '8px' }}>
      <ForceGraph2D
        graphData={data}
        nodeLabel="name"
        linkLabel="label"
        linkDirectionalArrowLength={3.5}
        linkDirectionalArrowRelPos={1}
        nodeRelSize={6}
        linkCurvature={0.1}
      />
    </div>
  );
};

export default GraphView;