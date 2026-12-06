import React, { useState, useEffect, useRef } from 'react';
import {
  BookOpen,
  Plus,
  Edit,
  Trash2,
  Eye,
  Check,
  CheckCircle2,
  FileText,
  UploadCloud,
  Image as ImageIcon,
  Link as LinkIcon,
  List,
  Quote,
  Heading,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  inputClass,
  Modal,
  SearchInput,
  Segmented,
  Skeleton,
  StatCard,
  StatGrid,
  textareaClass,
  Toolbar,
} from './admin/AdminUI';
import { BlogPost, fetchAdminBlogs, addBlog, updateBlog, deleteBlog, toggleBlogPublish } from '../data/blogs';
import { useLanguage } from '../context/LanguageContext';
import { compressImage } from '../lib/imageCompression';

export default function AdminBlogsTab({ onChanged }: { onChanged?: () => void } = {}) {
  const { lang } = useLanguage();
  const isLao = lang !== 'en';

  const [blogs, setBlogs] = useState<BlogPost[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');

  // Modal State
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingBlogId, setEditingBlogId] = useState<string | null>(null);
  const [blogToDelete, setBlogToDelete] = useState<BlogPost | null>(null);
  const [previewBlog, setPreviewBlog] = useState<BlogPost | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingBlogs, setIsLoadingBlogs] = useState(true);
  const [blogsLoadError, setBlogsLoadError] = useState<string | null>(null);
  const [coverImageLoadError, setCoverImageLoadError] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    excerpt: '',
    content: '',
    coverImage: '',
    coverImagePreview: '',
    isPublished: true
  });

  // Editor State
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isUploadingContentImg, setIsUploadingContentImg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const contentFileInputRef = useRef<HTMLInputElement>(null);

  const loadBlogs = async () => {
    setIsLoadingBlogs(true);
    setBlogsLoadError(null);
    try {
      setBlogs(await fetchAdminBlogs());
    } catch (error) {
      setBlogs([]);
      setBlogsLoadError(error instanceof Error ? error.message : (isLao ? 'ໂຫຼດບົດຄວາມບໍ່ສຳເລັດ' : 'Could not load articles from the backend.'));
    } finally {
      setIsLoadingBlogs(false);
    }
  };

  useEffect(() => {
    void loadBlogs();
    const handleUpdate = (event: Event) => {
      const updatedBlogs = (event as CustomEvent<BlogPost[]>).detail;
      if (Array.isArray(updatedBlogs)) {
        setBlogs(updatedBlogs);
        setBlogsLoadError(null);
      }
    };
    window.addEventListener('pasopkan_blogs_updated', handleUpdate);
    return () => window.removeEventListener('pasopkan_blogs_updated', handleUpdate);
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleOpenCreate = () => {
    setEditingBlogId(null);
    setFormData({
      title: '',
      excerpt: '',
      content: '',
      coverImage: '',
      coverImagePreview: '',
      isPublished: true
    });
    setCoverImageLoadError(false);
    setShowUrlInput(false);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (blog: BlogPost) => {
    setEditingBlogId(blog.id);
    setFormData({
      title: (isLao && blog.titleLao) ? blog.titleLao : blog.title,
      excerpt: (isLao && blog.excerptLao) ? blog.excerptLao : blog.excerpt,
      content: (isLao && blog.contentLao) ? blog.contentLao : blog.content,
      coverImage: blog.coverImage,
      coverImagePreview: blog.coverImageDisplay || blog.coverImage,
      isPublished: blog.isPublished ?? true
    });
    setCoverImageLoadError(false);
    setShowUrlInput(false);
    setIsEditorOpen(true);
  };

  const handleCoverFileUpload = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert(isLao ? 'ກະລຸນາເລືອກໄຟລ໌ຮູບພາບ' : 'Please select a valid image file.');
      return;
    }
    setIsUploadingCover(true);
    try {
      const compressed = await compressImage(file, 1280, 1280, 0.8);
      if (compressed) {
        setFormData(prev => ({ ...prev, coverImage: compressed, coverImagePreview: compressed }));
        setCoverImageLoadError(false);
        showToast(isLao ? 'ອັບໂຫຼດຮູບປົກສຳເລັດແລ້ວ' : 'Cover image uploaded successfully!');
      }
    } catch (err) {
      console.error('Failed to compress/upload cover image:', err);
      alert(isLao ? 'ເກີດຂໍ້ຜິດພາດໃນການປະມວນຜົນຮູບພາບ' : 'Failed to process image. Please try again.');
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleContentImageUpload = async (file: File) => {
    if (!file) return;
    setIsUploadingContentImg(true);
    try {
      const compressed = await compressImage(file, 1080, 1080, 0.75);
      if (compressed) {
        const imageMarkdown = `\n\n![Article Photo](${compressed})\n\n`;
        setFormData(prev => ({
          ...prev,
          content: prev.content + imageMarkdown
        }));
        showToast(isLao ? 'ແຊກຮູບພາບລົງໃນບົດຄວາມແລ້ວ' : 'Image inserted into article body!');
      }
    } catch (err) {
      console.error('Failed to insert inline content image:', err);
    } finally {
      setIsUploadingContentImg(false);
    }
  };

  const insertFormatting = (prefix: string, suffix = '', placeholder = '') => {
    const addition = `${prefix}${placeholder}${suffix}`;
    setFormData(prev => ({
      ...prev,
      content: prev.content ? `${prev.content}\n\n${addition}` : addition
    }));
  };

  const handleSaveBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.content.trim()) {
      alert(isLao ? 'ກະລຸນາປ້ອນຫົວຂໍ້ ແລະ ເນື້ອຫາບົດຄວາມ' : 'Please provide a title and article content.');
      return;
    }
    if (!formData.coverImage.trim()) {
      alert(isLao ? 'ກະລຸນາອັບໂຫຼດ ຫຼື ໃສ່ URL ຮູບໜ້າປົກ' : 'Please upload or provide a cover image URL.');
      return;
    }

    const payload: Partial<BlogPost> & { title: string; content: string } = {
      title: formData.title,
      titleLao: formData.title,
      slug: (formData.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '') || `post-${Date.now()}`,
      excerpt: formData.excerpt || formData.content.slice(0, 160) + '...',
      excerptLao: formData.excerpt || formData.content.slice(0, 160) + '...',
      content: formData.content,
      contentLao: formData.content,
      coverImage: formData.coverImage,
      author: {
        name: 'Pasopkan Admin',
        role: 'Administrator'
      },
      isPublished: true,
      tags: editingBlogId ? (blogs.find(b => b.id === editingBlogId)?.tags || []) : []
    };

    setIsSaving(true);
    try {
      if (editingBlogId) {
        await updateBlog(editingBlogId, payload);
        showToast(isLao ? 'ອັບເດດບົດຄວາມສຳເລັດແລ້ວ' : 'Blog post updated successfully!');
      } else {
        await addBlog(payload);
        showToast(isLao ? 'ສ້າງບົດຄວາມໃໝ່ສຳເລັດແລ້ວ' : 'New blog post published!');
      }
      setIsEditorOpen(false);
      loadBlogs();
      onChanged?.();
    } catch (err) {
      alert(err instanceof Error ? err.message : (isLao ? 'ບັນທຶກບົດຄວາມບໍ່ສຳເລັດ' : 'Failed to save blog post'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!blogToDelete) return;
    setIsSaving(true);
    try {
      await deleteBlog(blogToDelete.id);
      showToast(isLao ? 'ລຶບບົດຄວາມສຳເລັດແລ້ວ' : 'Blog post removed.');
      setBlogToDelete(null);
      loadBlogs();
      onChanged?.();
    } catch (err) {
      alert(err instanceof Error ? err.message : (isLao ? 'ລຶບບົດຄວາມບໍ່ສຳເລັດ' : 'Failed to delete blog post'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const updated = await toggleBlogPublish(id);
      if (updated) {
        showToast(updated.isPublished ? (isLao ? 'ເຜີຍແຜ່ບົດຄວາມໃນໜ້າຫຼັກແລ້ວ' : 'Blog published to Home Page') : (isLao ? 'ຍ້າຍໄປສະບັບຮ່າງແລ້ວ' : 'Blog moved to Drafts'));
        loadBlogs();
        onChanged?.();
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : (isLao ? 'ປ່ຽນສະຖານະບໍ່ສຳເລັດ' : 'Failed to update status'));
    }
  };

  const filteredBlogs = blogs
    .filter(b => {
      const matchesSearch = b.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (b.titleLao && b.titleLao.toLowerCase().includes(searchQuery.toLowerCase()));
      
      if (!matchesSearch) return false;
      if (statusFilter === 'published') return b.isPublished;
      if (statusFilter === 'draft') return !b.isPublished;
      return true;
    });

  const totalCount = blogs.length;
  const publishedCount = blogs.filter(b => b.isPublished).length;
  const draftCount = blogs.filter(b => !b.isPublished).length;

  return (
    <div className="space-y-4">
      {toastMessage && <Alert tone="success" onDismiss={() => setToastMessage(null)}>{toastMessage}</Alert>}

      <StatGrid cols={3}>
        <StatCard label={isLao ? 'ບົດຄວາມທັງໝົດ' : 'All articles'} value={totalCount} icon={<BookOpen />} />
        <StatCard label={isLao ? 'ເຜີຍແຜ່ແລ້ວ' : 'Published'} value={publishedCount} icon={<CheckCircle2 />} tone="success" />
        <StatCard label={isLao ? 'ສະບັບຮ່າງ' : 'Drafts'} value={draftCount} icon={<FileText />} />
      </StatGrid>

      <Card padded={false}>
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <Toolbar>
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={isLao ? 'ຄົ້ນຫາບົດຄວາມ' : 'Search articles'}
              className="sm:flex-1"
            />
            <Segmented
              label={isLao ? 'ສະຖານະ' : 'Status'}
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as typeof statusFilter)}
              options={[
                { value: 'all', label: isLao ? 'ທັງໝົດ' : 'All', count: totalCount },
                { value: 'published', label: isLao ? 'ເຜີຍແຜ່' : 'Published', count: publishedCount },
                { value: 'draft', label: isLao ? 'ຮ່າງ' : 'Drafts', count: draftCount },
              ]}
            />
            <Button variant="primary" onClick={handleOpenCreate} icon={<Plus className="h-4 w-4" />}>
              {isLao ? 'ຂຽນບົດຄວາມ' : 'New article'}
            </Button>
          </Toolbar>
        </div>

        {isLoadingBlogs && blogs.length === 0 ? (
          <div className="space-y-2 p-4">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : blogsLoadError ? (
          <EmptyState
            icon={<BookOpen />}
            title={isLao ? 'ໂຫຼດບົດຄວາມບໍ່ສຳເລັດ' : 'Could not load articles'}
            description={blogsLoadError}
            action={<Button onClick={() => void loadBlogs()} icon={<RotateCcw className="h-4 w-4" />}>{isLao ? 'ລອງໃໝ່' : 'Retry'}</Button>}
          />
        ) : filteredBlogs.length === 0 ? (
          <EmptyState
            icon={<BookOpen />}
            title={blogs.length === 0 ? (isLao ? 'ຍັງບໍ່ມີບົດຄວາມ' : 'No articles yet') : (isLao ? 'ບໍ່ພົບບົດຄວາມ' : 'No matching articles')}
            description={blogs.length === 0 ? (isLao ? 'ບົດຄວາມທີ່ເຜີຍແຜ່ຈະສະແດງໃນໜ້າຫຼັກ.' : 'Published articles appear on the home page.') : undefined}
            action={blogs.length === 0 ? <Button variant="primary" onClick={handleOpenCreate} icon={<Plus className="h-4 w-4" />}>{isLao ? 'ຂຽນບົດຄວາມ' : 'New article'}</Button> : undefined}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredBlogs.map((blog) => {
              const cover = blog.coverImageDisplay || blog.coverImage;
              return (
                <li key={blog.id} className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
                  <button type="button" onClick={() => setPreviewBlog(blog)} className="shrink-0" aria-label={isLao ? 'ເບິ່ງຕົວຢ່າງ' : 'Preview'}>
                    {cover ? (
                      <img src={cover} alt="" className="h-12 w-[72px] rounded-md border border-slate-200 bg-slate-100 object-cover" />
                    ) : (
                      <span className="grid h-12 w-[72px] place-items-center rounded-md bg-slate-100 text-slate-400"><ImageIcon className="h-4 w-4" /></span>
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setPreviewBlog(blog)} className="block max-w-full truncate text-left font-medium text-slate-900 hover:text-orange-600">
                      {blog.title}
                    </button>
                    <p className="truncate text-xs text-slate-500">
                      {blog.publishedAt}
                      {blog.excerpt ? ` · ${blog.excerpt}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle(blog.id)}
                    title={blog.isPublished ? (isLao ? 'ກົດເພື່ອປ່ຽນເປັນຮ່າງ' : 'Click to unpublish') : (isLao ? 'ກົດເພື່ອເຜີຍແຜ່' : 'Click to publish')}
                    className="hidden shrink-0 rounded-md sm:block"
                  >
                    <Badge tone={blog.isPublished ? 'success' : 'neutral'} dot>
                      {blog.isPublished ? (isLao ? 'ເຜີຍແຜ່' : 'Published') : (isLao ? 'ຮ່າງ' : 'Draft')}
                    </Badge>
                  </button>
                  <div className="flex shrink-0">
                    <IconButton label={isLao ? 'ເບິ່ງຕົວຢ່າງ' : 'Preview'} onClick={() => setPreviewBlog(blog)} className="hidden sm:grid"><Eye className="h-4 w-4" /></IconButton>
                    <IconButton label={isLao ? 'ແກ້ໄຂ' : 'Edit'} onClick={() => handleOpenEdit(blog)}><Edit className="h-4 w-4" /></IconButton>
                    <IconButton label={isLao ? 'ລຶບ' : 'Delete'} tone="danger" onClick={() => setBlogToDelete(blog)}><Trash2 className="h-4 w-4" /></IconButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {isEditorOpen && (
        <Modal
          title={editingBlogId ? (isLao ? 'ແກ້ໄຂບົດຄວາມ' : 'Edit article') : (isLao ? 'ຂຽນບົດຄວາມໃໝ່' : 'New article')}
          subtitle={isLao ? 'ບົດຄວາມທີ່ເຜີຍແຜ່ຈະສະແດງໃນໜ້າຫຼັກ' : 'Published articles appear on the home page'}
          icon={<BookOpen />}
          size="lg"
          onClose={() => setIsEditorOpen(false)}
        >
          <form onSubmit={handleSaveBlog}>
            <div className="space-y-4 p-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-700">{isLao ? 'ຮູບໜ້າປົກ' : 'Cover image'} <span className="text-rose-500">*</span></p>
                  <button type="button" onClick={() => setShowUrlInput(!showUrlInput)} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
                    <LinkIcon className="h-3 w-3" />
                    {showUrlInput ? (isLao ? 'ເຊື່ອງ URL' : 'Hide URL') : (isLao ? 'ໃຊ້ URL' : 'Use a URL')}
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,15rem)_1fr] sm:items-center">
                  <div
                    onDragOver={(e) => { e.preventDefault(); setIsDraggingCover(true); }}
                    onDragLeave={() => setIsDraggingCover(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingCover(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleCoverFileUpload(file);
                    }}
                    className={`relative aspect-video overflow-hidden rounded-lg border ${isDraggingCover ? 'border-orange-400 ring-2 ring-orange-500/20' : 'border-slate-200'} bg-slate-100`}
                  >
                    {formData.coverImagePreview && !coverImageLoadError ? (
                      <img src={formData.coverImagePreview} alt="" className="h-full w-full object-cover" onError={() => setCoverImageLoadError(true)} />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400">
                        <ImageIcon className="h-6 w-6" />
                        <span className="text-xs">{coverImageLoadError ? (isLao ? 'ໂຫຼດຮູບບໍ່ໄດ້' : 'Image failed to load') : (isLao ? 'ລາກຮູບມາວາງ' : 'Drop an image')}</span>
                      </div>
                    )}
                    {isUploadingCover && (
                      <div className="absolute inset-0 grid place-items-center bg-white/70"><Loader2 className="h-5 w-5 animate-spin text-slate-600" /></div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleCoverFileUpload(file);
                        e.target.value = '';
                      }}
                    />
                    <Button disabled={isUploadingCover} onClick={() => fileInputRef.current?.click()} icon={<UploadCloud className="h-4 w-4" />}>
                      {formData.coverImagePreview ? (isLao ? 'ປ່ຽນຮູບ' : 'Change image') : (isLao ? 'ເລືອກຮູບ' : 'Choose image')}
                    </Button>
                    <p className="text-xs text-slate-500">{isLao ? 'JPG, PNG ຫຼື WebP. ແນະນຳ 1600 × 900 px.' : 'JPG, PNG or WebP. 1600 × 900 px recommended.'}</p>
                  </div>
                </div>
                {showUrlInput && (
                  <input
                    type="url"
                    value={formData.coverImagePreview}
                    onChange={(e) => {
                      setFormData({ ...formData, coverImage: e.target.value, coverImagePreview: e.target.value });
                      setCoverImageLoadError(false);
                    }}
                    placeholder="https://example.com/image.jpg"
                    className={`${inputClass} font-mono text-xs`}
                  />
                )}
              </div>

              <Field label={<>{isLao ? 'ຫົວຂໍ້' : 'Title'} <span className="text-rose-500">*</span></>}>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder={isLao ? 'ເຊັ່ນ: 5 ງານບຸນທີ່ຕ້ອງໄປໃນລາວປີນີ້' : 'e.g. 5 festivals to see in Laos this year'}
                  className={inputClass}
                />
              </Field>

              <Field label={isLao ? 'ສະຫຼຸບຫຍໍ້' : 'Summary'} hint={isLao ? 'ສະແດງໃນກາດໜ້າຫຼັກ. ປະຫວ່າງໄວ້ເພື່ອໃຊ້ຕົ້ນເນື້ອຫາ.' : 'Shown on the home page card. Leave empty to use the start of the article.'}>
                <textarea
                  rows={2}
                  value={formData.excerpt}
                  onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })}
                  className={textareaClass}
                />
              </Field>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-700">{isLao ? 'ເນື້ອຫາ' : 'Article'} <span className="text-rose-500">*</span></p>
                  <input
                    ref={contentFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleContentImageUpload(file);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <Button size="sm" variant="ghost" onClick={() => insertFormatting('### ', '\n', isLao ? 'ຫົວຂໍ້ຍ່ອຍ' : 'Section heading')} icon={<Heading className="h-3.5 w-3.5" />}>{isLao ? 'ຫົວຂໍ້' : 'Heading'}</Button>
                    <Button size="sm" variant="ghost" onClick={() => insertFormatting('- ', '\n', isLao ? 'ລາຍການ' : 'List item')} icon={<List className="h-3.5 w-3.5" />}>{isLao ? 'ລາຍການ' : 'List'}</Button>
                    <Button size="sm" variant="ghost" onClick={() => insertFormatting('> ', '\n', isLao ? 'ຂໍ້ຄວາມອ້າງອີງ' : 'Quote')} icon={<Quote className="h-3.5 w-3.5" />}>{isLao ? 'ອ້າງອີງ' : 'Quote'}</Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isUploadingContentImg}
                      onClick={() => contentFileInputRef.current?.click()}
                      icon={isUploadingContentImg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
                    >
                      {isLao ? 'ຮູບ' : 'Image'}
                    </Button>
                  </div>
                </div>
                <textarea
                  rows={12}
                  required
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  placeholder={isLao ? 'ຂຽນເນື້ອຫາທີ່ນີ້. ໃຊ້ ### ສຳລັບຫົວຂໍ້ຍ່ອຍ ແລະ - ສຳລັບລາຍການ.' : 'Write here. Use ### for subheadings and - for lists.'}
                  className={`${textareaClass} leading-relaxed`}
                />
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:justify-end">
              <Button onClick={() => setIsEditorOpen(false)}>{isLao ? 'ຍົກເລີກ' : 'Cancel'}</Button>
              <Button type="submit" variant="primary" disabled={isSaving} icon={<Check className="h-4 w-4" />}>
                {isSaving ? (isLao ? 'ກຳລັງບັນທຶກ…' : 'Saving…') : (isLao ? 'ບັນທຶກ' : 'Save')}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {blogToDelete && (
        <Modal
          title={isLao ? 'ລຶບບົດຄວາມ' : 'Delete article'}
          subtitle={isLao ? 'ລຶບແລ້ວກູ້ຄືນບໍ່ໄດ້' : 'This cannot be undone'}
          icon={<Trash2 />}
          tone="danger"
          onClose={() => setBlogToDelete(null)}
          footer={
            <>
              <Button onClick={() => setBlogToDelete(null)}>{isLao ? 'ຍົກເລີກ' : 'Cancel'}</Button>
              <Button variant="danger" onClick={handleDeleteConfirm} icon={<Trash2 className="h-4 w-4" />}>{isLao ? 'ລຶບບົດຄວາມ' : 'Delete article'}</Button>
            </>
          }
        >
          <p className="p-5 text-sm text-slate-700">“{blogToDelete.title}”</p>
        </Modal>
      )}

      {previewBlog && (
        <Modal title={isLao ? 'ຕົວຢ່າງບົດຄວາມ' : 'Article preview'} icon={<Eye />} size="lg" onClose={() => setPreviewBlog(null)}>
          <article className="p-5">
            {(previewBlog.coverImageDisplay || previewBlog.coverImage) && (
              <img src={previewBlog.coverImageDisplay || previewBlog.coverImage} alt="" className="aspect-video w-full rounded-lg bg-slate-100 object-cover" />
            )}
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
              <Badge tone={previewBlog.isPublished ? 'success' : 'neutral'} dot>{previewBlog.isPublished ? (isLao ? 'ເຜີຍແຜ່' : 'Published') : (isLao ? 'ຮ່າງ' : 'Draft')}</Badge>
              <span>{previewBlog.publishedAt}</span>
            </div>
            <h2 className="mt-2 text-xl font-semibold text-slate-900">
              {isLao && previewBlog.titleLao ? previewBlog.titleLao : previewBlog.title}
            </h2>
            <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {isLao && previewBlog.contentLao ? previewBlog.contentLao : previewBlog.content}
            </div>
          </article>
        </Modal>
      )}
    </div>
  );
}
