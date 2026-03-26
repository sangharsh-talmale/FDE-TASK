import React from 'react';
import ChatInterface from './components/ChatInterface';
import GraphView from './components/GraphView';

function App() {
  return (
    <div style={{ padding: '20px', fontFamily: 'Arial, sans-serif' }}>
      <h1>SAP O2C Graph Explorer</h1>
      <div style={{ marginBottom: '40px' }}>
        <ChatInterface />
      </div>
      <div style={{ border: '1px solid #ccc', borderRadius: '8px' }}>
        <GraphView />
      </div>
    </div>
  );
}

export default App;
