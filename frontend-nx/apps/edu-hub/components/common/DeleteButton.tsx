import React from 'react';
import IconButton from '@mui/material/IconButton';
import { MdDelete } from 'react-icons/md';

interface DeleteButtonProps {
  handleDelete: () => void;
  /** Accessible name, e.g. what gets deleted. */
  ariaLabel?: string;
}

const DeleteButton: React.FC<DeleteButtonProps> = ({ handleDelete, ariaLabel }) => (
  <div>
    <IconButton onClick={handleDelete} aria-label={ariaLabel}>
      <MdDelete size="0.75em" className="text-red-500" />
    </IconButton>
  </div>
);

export default DeleteButton;
