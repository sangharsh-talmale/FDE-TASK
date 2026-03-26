import React, { useState } from 'react';
import axios from 'axios';

const ChatInterface = () => {
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleQuery = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setLoading(true);
    try {
      const response = await axios.post('/api/chat', { prompt });
      setResult(response.data);
    } catch (error) {
      console.error("Chat Error:", error);
      setResult({ error: "Failed to communicate with the SAP analyst." });
    } finally {
      setLoading(false);
    }
  };

  const renderAnalytics = (data, status) => {
    if (!data || !Array.isArray(data)) {
      // Handle case where data might be the "incompleteFlows" object
      if (typeof data === 'object' && data !== null) {
        return (
          <div style={{ marginTop: '20px' }}>
            {Object.entries(data).map(([key, list]) => (
              <div key={key} style={{ marginBottom: '15px' }}>
                <strong style={{ textTransform: 'capitalize' }}>{key.replace(/([A-Z])/g, ' $1')}:</strong>
                <ul style={{ maxHeight: '150px', overflowY: 'auto', fontSize: '13px' }}>
                  {list.length > 0 ? list.map(id => <li key={id}>{id}</li>) : <li>None found</li>}
                </ul>
              </div>
            ))}
          </div>
        );
      }
      return null;
    }

    return (
      <div style={{ marginTop: '20px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #ddd', textAlign: 'left' }}>
              <th style={{ padding: '8px' }}>Entity/ID</th>
              <th style={{ padding: '8px' }}>Details/Count</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item, idx) => (
              <tr key={idx} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '8px' }}>{item.id || item}</td>
                <td style={{ padding: '8px' }}>
                  {item.count !== undefined ? item.count : (item.status || (typeof item === 'object' ? (() => {
                    const meta = { ...(item.data || {}), ...item };
                    const entries = Object.entries(meta)
                      .filter(([k]) => !['id', 'type', 'data', 'color', 'name', 'val'].includes(k))
                      .filter(([_, v]) => v !== null && v !== undefined && v !== '')
                      .slice(0, 4);
                    
                    if (entries.length === 0) return 'No details available';
                    
                    return entries.map(([k, v]) => {
                      const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
                      return `${k}: ${val}`;
                    }).join(' | ');
                  })() : 'N/A'))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderTrace = (trace) => {
    const steps = ['customer', 'order', 'delivery', 'invoice', 'payment'];
    const hasFlow = trace.status?.toLowerCase().includes("flow") && steps.some(step => trace[step]);
    
    return (
      <div style={{ marginTop: '20px' }}>
        {hasFlow && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
          {steps.map((step, index) => {
            const doc = trace[step]; // Now 'doc' is an object or null
            const isFound = !!doc;
            const displayId = doc ? doc.id : null;
            return (
              <React.Fragment key={step}>
                <div style={{
                  padding: '15px',
                  borderRadius: '6px',
                  border: `2px solid ${isFound ? '#4CAF50' : '#FF4D4D'}`,
                  backgroundColor: isFound ? '#E8F5E9' : '#FFEBEE',
                  textAlign: 'center',
                  minWidth: '120px'
                }}>
                  <strong style={{ display: 'block', fontSize: '12px', color: '#666' }}>{step.toUpperCase()}</strong>
                  <span style={{ fontSize: '14px' }}>{displayId || 'Missing'}</span>
                  {doc && typeof doc === 'object' && (
                    <div style={{ fontSize: '10px', color: '#444', marginTop: '5px', textAlign: 'left', borderTop: '1px solid #ddd', paddingTop: '5px' }}>
                      {Object.entries(doc).filter(([k]) => k !== 'id' && k !== 'type' && k !== 'data').slice(0, 3).map(([k, v]) => (
                        <div key={k}><strong>{k}:</strong> {String(v)}</div>
                      ))}
                    </div>
                  )}
                </div>
                {index < steps.length - 1 && <span style={{ fontSize: '24px' }}>➔</span>}
              </React.Fragment>
            );
          })}
        </div>
        )}
        <div style={{ marginTop: '20px', padding: '10px', backgroundColor: '#FFF', borderRadius: '4px', borderLeft: '5px solid #2196F3' }}>
          <strong>Status:</strong> {trace.status}
        </div>
        {trace.data && renderAnalytics(trace.data, trace.status)}
      </div>
    );
  };

  return (
    <div style={{ backgroundColor: '#F9FAFB', padding: '20px', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
      <form onSubmit={handleQuery} style={{ display: 'flex', gap: '10px' }}>
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask about a Sales Order ID (e.g., 'Trace lifecycle for 740506')..."
          style={{ flex: 1, padding: '12px', borderRadius: '4px', border: '1px solid #D1D5DB' }}
        />
        <button 
          type="submit" 
          disabled={loading}
          style={{ 
            padding: '10px 20px', 
            backgroundColor: '#2563EB', 
            color: 'white', 
            border: 'none', 
            borderRadius: '4px', 
            cursor: loading ? 'not-allowed' : 'pointer' 
          }}
        >
          {loading ? 'Analyzing...' : 'Analyze'}
        </button>
      </form>

      {result && (
        <div style={{ marginTop: '20px' }}>
          {result.isFallback && (
            <div style={{ padding: '8px', backgroundColor: '#FFFBEB', color: '#92400E', fontSize: '12px', borderRadius: '4px', marginBottom: '10px' }}>
              ⚠️ Local Fallback Mode Enabled (LLM Offline)
            </div>
          )}
          
          {result.error ? (
            <div style={{ color: '#DC2626' }}>{result.error}</div>
          ) : (
            <div>
              {result.message && typeof result.message === 'object' ? (
                renderTrace(result.message)
              ) : (
                <p>{result.message}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ChatInterface;