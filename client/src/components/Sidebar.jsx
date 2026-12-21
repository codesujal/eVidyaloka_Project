import { useState } from "react";

export function Sidebar({
  user,
  chats,
  activeChatId,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onLogout,
}) {
  const [confirmingId, setConfirmingId] = useState(null);

  function handleConfirmDelete(e, id) {
    e.stopPropagation();
    setConfirmingId(null);
    onDeleteChat(id);
  }

  function handleCancelDelete(e) {
    e.stopPropagation();
    setConfirmingId(null);
  }

  return (
    <aside
      className={`sidebar ${collapsed ? "collapsed" : ""} ${
        mobileOpen ? "mobile-open" : ""
      }`}
    >
      <div className="sidebar-header">
        <div className="sidebar-top-row">
          {(!collapsed || mobileOpen) && <span className="sidebar-brand">eVidyaloka</span>}
          <button
            type="button"
            className="collapse-btn desktop-only"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand chats" : "Collapse chats"}
            aria-label={collapsed ? "Expand chats sidebar" : "Collapse chats sidebar"}
          >
            {collapsed ? "›" : "‹"}
          </button>
          <button
            type="button"
            className="collapse-btn mobile-only"
            onClick={onCloseMobile}
            aria-label="Close chats menu"
          >
            ×
          </button>
        </div>

        {(!collapsed || mobileOpen) && (
          <button type="button" className="btn-new" onClick={onNewChat}>
            + New chat
          </button>
        )}
      </div>

      {(!collapsed || mobileOpen) && (
        <>
          <div className="chat-list">
            {chats.length === 0 ? (
              <p className="empty-list">No saved chats yet.</p>
            ) : (
              chats.map((chat) => {
                const isConfirming = confirmingId === chat._id;

                return (
                  <div
                    key={chat._id}
                    className={`chat-item ${chat._id === activeChatId ? "active" : ""} ${
                      isConfirming ? "confirming" : ""
                    }`}
                  >
                    <button
                      type="button"
                      className="chat-item-btn"
                      onClick={() => {
                        setConfirmingId(null);
                        onSelectChat(chat._id);
                      }}
                      title={chat.title}
                    >
                      <span className="chat-title">{chat.title}</span>
                      <span className="chat-meta">{chat.level}</span>
                    </button>

                    {isConfirming ? (
                      <div className="chat-confirm-actions">
                        <button
                          type="button"
                          className="chat-confirm-btn delete"
                          onClick={(e) => handleConfirmDelete(e, chat._id)}
                          aria-label={`Confirm delete ${chat.title}`}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="chat-confirm-btn cancel"
                          onClick={handleCancelDelete}
                          aria-label="Cancel delete"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="chat-delete-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmingId(chat._id);
                        }}
                        aria-label={`Delete ${chat.title}`}
                        title="Delete chat"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="sidebar-footer">
            <span className="user-pill">@{user.username}</span>
            <button type="button" className="btn-ghost" onClick={onLogout}>
              Logout
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
